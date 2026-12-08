-- Overenie bločkov vo Finančnej správe (eKasa) podľa UID „O-…“ z qr_raw.
--
-- Výsledok je v samostatnej tabuľke, nie v stĺpcoch expense_documents:
-- zápis do bločku by spustil set_updated_at a posunul updated_at, podľa
-- ktorého konektor Pohody a história poznajú zmenu dokladu — overenie
-- doklad meniť nesmie. Overuje server (hook /api/public/hooks/blocky-overenie-fs):
--   * hneď po vložení bločku s UID (spúšťač nižšie, pg_net — uloženie nečaká),
--   * po zmene qr_raw,
--   * cron každých 10 min dávka 10 s pauzou 3 s — len bločky neodovzdané do
--     Pohody alebo vytvorené za posledných 30 dní; staršie odovzdané len ručne
--     („Overiť znova“). FS má jeden limit pre celý server (HTTP 739) a ten
--     potrebujú hlavne používatelia pri skenovaní QR.

create table if not exists public.expense_fs_overenie (
  expense_id uuid primary key references public.expense_documents(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  uid text not null,
  stav text not null check (stav in ('overene', 'nesedi', 'nenajdene', 'chyba')),
  overene_at timestamptz not null default now(),
  -- [{pole: suma|dph|datum|ico, doklad, fs}] v čase overenia
  rozdiel jsonb,
  -- údaje z FS {suma, dph, datum, ico}; rozhranie z nich počíta stav naživo
  fs jsonb,
  dovod text,
  pokusy integer not null default 1
);

create index if not exists expense_fs_overenie_company_idx on public.expense_fs_overenie (company_id, stav);

alter table public.expense_fs_overenie enable row level security;

drop policy if exists "clenovia citaju overenie fs" on public.expense_fs_overenie;
create policy "clenovia citaju overenie fs" on public.expense_fs_overenie for select to authenticated
  using (public.is_company_member(company_id, (select auth.uid())));

drop policy if exists "mfa ak je zapnute" on public.expense_fs_overenie;
create policy "mfa ak je zapnute" on public.expense_fs_overenie as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

select public.vlastny_pristup_politiky_na('expense_fs_overenie', 'company_id', 'doklady');

revoke all on public.expense_fs_overenie from anon, public, authenticated;
grant select on public.expense_fs_overenie to authenticated;
grant all on public.expense_fs_overenie to service_role;

-- Posledný 739 z FS (jeden riadok). Zapisuje server pri každom 739 — aj pri
-- skenovaní QR; cron aj okamžité overenie bločkov 15 minút po ňom nebežia.
create table if not exists public.fs_ekasa_limit (
  id smallint primary key default 1 check (id = 1),
  posledny_739_at timestamptz
);
alter table public.fs_ekasa_limit enable row level security;
revoke all on public.fs_ekasa_limit from anon, public, authenticated;
grant all on public.fs_ekasa_limit to service_role;

-- Bločky na overenie. p_ids = len tieto (okamžité overenie), inak dávka cronu:
-- bez výsledku / so zmeneným UID, potom chyby (po hodine, max 5 pokusov) a
-- nenájdené čerstvé bločky (FS offline doklady eviduje neskôr; po dni, max 3).
-- Cron berie len neodovzdané do Pohody alebo vytvorené za posledných 30 dní.
create or replace function public.blocky_na_overenie_fs(p_limit integer, p_ids uuid[] default null)
returns table (id uuid, company_id uuid, uid text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with b as (
    select e.id, e.company_id, e.created_at, e.exported_at,
           upper(substring(e.qr_raw from '(?i)O-[0-9A-F]{16,}')) as uid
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
     or (p_ids is null and o.stav = 'chyba' and o.overene_at < now() - interval '1 hour' and o.pokusy < 5)
     or (p_ids is null and o.stav = 'nenajdene' and o.overene_at < now() - interval '1 day'
         and o.pokusy < 3 and b.created_at > now() - interval '14 days')
  order by (o.expense_id is null or o.uid is distinct from b.uid) desc, b.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

revoke all on function public.blocky_na_overenie_fs(integer, uuid[]) from public, anon, authenticated;
grant execute on function public.blocky_na_overenie_fs(integer, uuid[]) to service_role;

-- Okamžité overenie: požiadavka cez pg_net (asynchrónne, odíde až po commite,
-- uloženie bločku nečaká). Token sa číta za behu z úlohy cronu nižšie, aby
-- nebol v kóde funkcie (prosrc vidí každý prihlásený) a aby ho výmena tokenu
-- (faktero_vymen_cron_token) zmenila aj tu. Akákoľvek chyba len varuje —
-- uloženie bločku kvôli overeniu nikdy nezlyhá; neoverené dorobí cron.
create or replace function public.faktero_overenie_fs_hned(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  _token text;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  select substring(command from $r$'x-faktero-cron-token'\s*,\s*'([^']+)'$r$)
    into _token
  from cron.job
  where jobname = 'faktero-blocky-overenie-fs';
  if _token is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://www.faktero.sk/api/public/hooks/blocky-overenie-fs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-faktero-cron-token', _token),
    body := jsonb_build_object('ids', to_jsonb(p_ids[1:50])),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'overenie bločku vo FS sa nespustilo: %', sqlerrm;
end;
$$;

revoke all on function public.faktero_overenie_fs_hned(uuid[]) from public, anon, authenticated;

create or replace function public.faktero_overenie_fs_po_vlozeni()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  _ids uuid[];
begin
  select array_agg(n.id) into _ids
  from (select id from nove where qr_raw ~* 'O-[0-9A-F]{16,}' limit 50) n;
  perform public.faktero_overenie_fs_hned(_ids);
  return null;
end;
$$;

create or replace function public.faktero_overenie_fs_po_zmene_qr()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.qr_raw ~* 'O-[0-9A-F]{16,}' then
    perform public.faktero_overenie_fs_hned(array[new.id]);
  end if;
  return null;
end;
$$;

revoke all on function public.faktero_overenie_fs_po_vlozeni() from public, anon, authenticated;
revoke all on function public.faktero_overenie_fs_po_zmene_qr() from public, anon, authenticated;

drop trigger if exists zz_expense_documents_overenie_fs on public.expense_documents;
create trigger zz_expense_documents_overenie_fs
  after insert on public.expense_documents
  referencing new table as nove
  for each statement execute function public.faktero_overenie_fs_po_vlozeni();

drop trigger if exists zz_expense_documents_overenie_fs_qr on public.expense_documents;
create trigger zz_expense_documents_overenie_fs_qr
  after update of qr_raw on public.expense_documents
  for each row
  when (old.qr_raw is distinct from new.qr_raw)
  execute function public.faktero_overenie_fs_po_zmene_qr();

-- Cron: každých 10 minút dávka 30 bločkov. Hook odpovie hneď (202) a overuje
-- na pozadí, pg_net čaká len na prijatie. Token z existujúceho jobu.
do $$
declare
  _token text;
begin
  select substring(command from $r$'x-faktero-cron-token'\s*,\s*'([^']+)'$r$)
    into _token
  from cron.job
  where jobname = 'faktero-stock-alerts-daily';
  if _token is null then
    raise exception 'Token cronu sa nepodarilo prevziať z faktero-stock-alerts-daily';
  end if;

  if exists (select 1 from cron.job where jobname = 'faktero-blocky-overenie-fs') then
    perform cron.unschedule('faktero-blocky-overenie-fs');
  end if;

  perform cron.schedule(
    'faktero-blocky-overenie-fs',
    '*/10 * * * *',
    format($c$
  SELECT net.http_post(
    url := 'https://www.faktero.sk/api/public/hooks/blocky-overenie-fs',
    headers := jsonb_build_object('Content-Type','application/json','x-faktero-cron-token',%L),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$c$, _token)
  );
end $$;

-- Stav: curl https://www.faktero.sk/api/public/hooks/blocky-overenie-fs -H "x-faktero-cron-token: $FAKTERO_CRON_TOKEN"
