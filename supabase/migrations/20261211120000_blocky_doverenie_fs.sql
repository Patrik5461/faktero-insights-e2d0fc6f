-- Dooverenie bločkov uložených bez údajov z Finančnej správy (2026-12-11).
--
-- Keď FS pri skenovaní QR neodpovedala (HTTP 739 — limit dopytov, timeout),
-- bloček sa uložil len z QR / fotky: bez položiek, často bez predajcu.
-- Overovací beh (hook /api/public/hooks/blocky-overenie-fs) ho po nájdení vo FS
-- doplní (len prázdne polia — `blocek-z-fs.ts`). Táto migrácia mení len výber
-- bločkov na rade:
--   * bločky bez údajov z FS (žiadne položky alebo bez názvu predajcu,
--     neodovzdané, nezamknuté) idú v dávke prvé,
--   * ich chyba (FS nedostupná) sa skúša znova už po 10 min, najviac 12-krát
--     (ostatné ako doteraz po hodine, 5-krát),
--   * pri explicitnom zozname (p_ids) sa vráti aj bloček bez údajov z FS, ktorý
--     už výsledok má — na jednorazové dooverenie bločkov overených ešte pred
--     touto zmenou (`select public.faktero_overenie_fs_hned(array[...])`).
-- Cron (výber bez p_ids) overené bločky znova neberie — FS by sa pýtala dookola
-- aj na bloček, ktorý sa doplniť nedá (zámok, FS bez položiek).

create or replace function public.blocky_na_overenie_fs(p_limit integer, p_ids uuid[] default null)
returns table (id uuid, company_id uuid, uid text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with b as (
    select e.id, e.company_id, e.created_at, e.exported_at,
           upper(substring(e.qr_raw from '(?i)O-[0-9A-F]{16,}')) as uid,
           (
             e.exported_at is null and e.locked_at is null
             and (
               coalesce(jsonb_typeof(e.items), 'null') <> 'array'
               or e.items = '[]'::jsonb
               or nullif(btrim(coalesce(e.supplier_name, '')), '') is null
             )
           ) as bez_fs
    from public.expense_documents e
    where e.qr_raw ~* 'O-[0-9A-F]{16,}'
      and (
        (p_ids is not null and e.id = any (p_ids))
        or (p_ids is null and (e.exported_at is null or e.created_at > now() - interval '30 days'))
      )
  )
  select b.id, b.company_id, b.uid
  from b
  left join public.expense_fs_overenie o on o.expense_id = b.id
  where o.expense_id is null
     or o.uid is distinct from b.uid
     or (p_ids is not null and b.bez_fs)
     or (p_ids is null and o.stav = 'chyba' and b.bez_fs
         and o.overene_at < now() - interval '10 minutes' and o.pokusy < 12)
     or (p_ids is null and o.stav = 'chyba' and o.overene_at < now() - interval '1 hour' and o.pokusy < 5)
     or (p_ids is null and o.stav = 'nenajdene' and o.overene_at < now() - interval '1 day'
         and o.pokusy < 3 and b.created_at > now() - interval '14 days')
  order by b.bez_fs desc,
           (o.expense_id is null or o.uid is distinct from b.uid) desc,
           b.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

revoke all on function public.blocky_na_overenie_fs(integer, uuid[]) from public, anon, authenticated;
grant execute on function public.blocky_na_overenie_fs(integer, uuid[]) to service_role;
