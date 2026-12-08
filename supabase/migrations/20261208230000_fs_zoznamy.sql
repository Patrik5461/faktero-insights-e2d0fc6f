-- Zoznamy Finančnej správy SR v databáze (FAK — kontrola partnerov).
--
-- Zdroje: denné súbory bez kľúča na https://report.financnasprava.sk/<zoznam>.zip
--   ds_dph_iban — platitelia DPH s číslami účtov na podnikanie (§ 52 ods. 16 DP)
--   ds_iz_ran   — index daňovej spoľahlivosti (§ 52 ods. 18 DP)
--   ds_dsdd     — daňoví dlžníci (§ 52 ods. 1 písm. a) DP) — BEZ IČO, len názov + adresa
--   ds_dphs     — registrovaní pre DPH (§ 52 ods. 5) — druh registrácie
--   ds_dphz     — platitelia s dôvodmi na zrušenie registrácie (§ 52 ods. 6)
--   ds_dphv     — vymazaní platitelia (§ 52 ods. 8)
--
-- Import robí server (hook /api/public/hooks/fs-zoznamy, cron v ďalšej
-- migrácii): fs_import_zacni → dávky do fs_zaznamy s novou verziou →
-- fs_import_dokonci prepne aktívnu verziu jedným UPDATE → fs_import_uprac
-- po kúskoch zmaže staré. Dotazy cez fs_partneri čítajú len aktívnu verziu,
-- takže polovičný zoznam nikdy nevidia.
--
-- Tabuľky sú verejné dáta, ale priamo ich nečíta nikto okrem service_role
-- (RLS zapnuté, žiadna politika). Prihlásený sa pýta len cez fs_partneri
-- podľa kľúča — nedá sa cez API stiahnuť celý zoznam (licencia ds_dph_iban
-- je CC BY-NC-ND).

create table if not exists public.fs_zoznamy (
  zoznam text primary key
    check (zoznam in ('ds_dph_iban','ds_iz_ran','ds_dsdd','ds_dphs','ds_dphz','ds_dphv')),
  aktivna_verzia bigint,
  datum_zoznamu date,
  riadkov integer,
  zdroj text,
  etag text,
  stiahnute_at timestamptz,
  skontrolovane_at timestamptz,
  importuje_sa bigint,
  import_zacaty_at timestamptz,
  chyba text,
  chyba_at timestamptz
);

create sequence if not exists public.fs_zoznamy_verzia_seq;

create table if not exists public.fs_zaznamy (
  zoznam text not null,
  verzia bigint not null,
  ico text,          -- 8 číslic
  dic text,          -- 10 číslic (IČ DPH bez „SK“)
  kluc text,         -- IBAN (ds_dph_iban) / kľúč názvu (ds_dsdd)
  hodnota text,      -- druh registrácie / index / PSČ dlžníka / rok porušenia
  suma numeric(16,2),-- nedoplatok dlžníka
  datum date,        -- platiteľ od / zverejnené / vymazané
  nazov text,        -- len dlžníci (zhoda podľa názvu treba ukázať)
  obec text
);

create index if not exists fs_zaznamy_ico on public.fs_zaznamy (zoznam, verzia, ico) where ico is not null;
create index if not exists fs_zaznamy_dic on public.fs_zaznamy (zoznam, verzia, dic) where dic is not null;
create index if not exists fs_zaznamy_kluc on public.fs_zaznamy (zoznam, verzia, kluc) where kluc is not null;
create index if not exists fs_zaznamy_verzia on public.fs_zaznamy (zoznam, verzia);

alter table public.fs_zoznamy enable row level security;
alter table public.fs_zaznamy enable row level security;
revoke all on public.fs_zoznamy, public.fs_zaznamy from public, anon, authenticated;
grant select, insert, update, delete on public.fs_zoznamy, public.fs_zaznamy to service_role;
revoke all on sequence public.fs_zoznamy_verzia_seq from public, anon, authenticated;
grant usage, select on sequence public.fs_zoznamy_verzia_seq to service_role;

insert into public.fs_zoznamy (zoznam)
values ('ds_dph_iban'),('ds_iz_ran'),('ds_dsdd'),('ds_dphs'),('ds_dphz'),('ds_dphv')
on conflict do nothing;

-- ── Import (len service_role) ───────────────────────────────────────────

create or replace function public.fs_import_zacni(_zoznam text, _datum date, _etag text, _zdroj text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  _v bigint;
  _bezi bigint;
  _od timestamptz;
begin
  select importuje_sa, import_zacaty_at into _bezi, _od
    from fs_zoznamy where zoznam = _zoznam for update;
  if not found then raise exception 'Neznámy zoznam %', _zoznam; end if;
  -- Rozbehnutý import (iný proces) sa rešpektuje hodinu, potom sa berie za mŕtvy.
  if _bezi is not null and _od > now() - interval '1 hour' then
    raise exception 'Import zoznamu % už beží (verzia %)', _zoznam, _bezi;
  end if;
  -- Riadky mŕtveho importu (starší ako hodina) zmaže fs_import_uprac.
  _v := nextval('fs_zoznamy_verzia_seq');
  update fs_zoznamy
     set importuje_sa = _v, import_zacaty_at = now()
   where zoznam = _zoznam;
  return _v;
end $$;

create or replace function public.fs_import_dokonci(
  _zoznam text, _verzia bigint, _riadkov integer, _datum date, _etag text, _zdroj text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _pocet integer;
  _predtym integer;
begin
  perform 1 from fs_zoznamy where zoznam = _zoznam and importuje_sa = _verzia for update;
  if not found then raise exception 'Import % verzie % nie je rozbehnutý', _zoznam, _verzia; end if;

  select count(*) into _pocet from fs_zaznamy where zoznam = _zoznam and verzia = _verzia;
  if _pocet <> _riadkov then
    raise exception 'Zoznam %: v databáze % riadkov, očakávaných %', _zoznam, _pocet, _riadkov;
  end if;
  select riadkov into _predtym from fs_zoznamy where zoznam = _zoznam;
  -- Ochrana pred odrezaným súborom: zoznam sa zo dňa na deň neprepadne na polovicu.
  if coalesce(_predtym, 0) > 1000 and _pocet < _predtym / 2 then
    update fs_zoznamy set importuje_sa = null, import_zacaty_at = null,
      chyba = format('Nový zoznam má len %s riadkov (predtým %s) — ostáva starý.', _pocet, _predtym),
      chyba_at = now()
     where zoznam = _zoznam;
    return jsonb_build_object('prepnute', false, 'riadkov', _pocet, 'predtym', _predtym);
  end if;

  update fs_zoznamy
     set aktivna_verzia = _verzia,
         riadkov = _pocet,
         datum_zoznamu = _datum,
         etag = _etag,
         zdroj = _zdroj,
         stiahnute_at = now(),
         skontrolovane_at = now(),
         importuje_sa = null,
         import_zacaty_at = null,
         chyba = null,
         chyba_at = null
   where zoznam = _zoznam;
  return jsonb_build_object('prepnute', true, 'riadkov', _pocet, 'predtym', _predtym);
end $$;

-- Zmaže najviac _limit riadkov neaktívnych verzií (staré aj mŕtve importy).
create or replace function public.fs_import_uprac(_zoznam text, _limit integer default 50000)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _akt bigint;
  _bezi bigint;
  _n integer;
begin
  select aktivna_verzia, case when import_zacaty_at > now() - interval '1 hour' then importuje_sa end
    into _akt, _bezi
    from fs_zoznamy where zoznam = _zoznam;
  delete from fs_zaznamy
   where ctid in (
     select ctid from fs_zaznamy
      where zoznam = _zoznam
        and verzia is distinct from _akt
        and verzia is distinct from _bezi
      limit greatest(1, least(_limit, 200000))
   );
  get diagnostics _n = row_count;
  return _n;
end $$;

create or replace function public.fs_import_chyba(_zoznam text, _verzia bigint, _chyba text)
returns void
language sql
security definer
set search_path = public
as $$
  update fs_zoznamy
     set chyba = left(_chyba, 1000), chyba_at = now(),
         importuje_sa = case when importuje_sa = _verzia then null else importuje_sa end,
         import_zacaty_at = case when importuje_sa = _verzia then null else import_zacaty_at end
   where zoznam = _zoznam;
$$;

-- Súbor sa nezmenil (ETag) — len zapísať, že sme sa pýtali.
create or replace function public.fs_import_bez_zmeny(_zoznam text)
returns void
language sql
security definer
set search_path = public
as $$
  update fs_zoznamy set skontrolovane_at = now(), chyba = null, chyba_at = null where zoznam = _zoznam;
$$;

revoke execute on function public.fs_import_zacni(text, date, text, text) from public;
revoke execute on function public.fs_import_dokonci(text, bigint, integer, date, text, text) from public;
revoke execute on function public.fs_import_uprac(text, integer) from public;
revoke execute on function public.fs_import_chyba(text, bigint, text) from public;
revoke execute on function public.fs_import_bez_zmeny(text) from public;
grant execute on function public.fs_import_zacni(text, date, text, text) to service_role;
grant execute on function public.fs_import_dokonci(text, bigint, integer, date, text, text) to service_role;
grant execute on function public.fs_import_uprac(text, integer) to service_role;
grant execute on function public.fs_import_chyba(text, bigint, text) to service_role;
grant execute on function public.fs_import_bez_zmeny(text) to service_role;

-- ── Dotaz podľa kľúča (prihlásený aj server) ────────────────────────────
--
-- _p = [{"k": "<ľubovoľný kľúč>", "ico": "12345678", "dic": "2020123456",
--        "nazov": "<kľúč názvu>", "psc": "81101"}, …] — najviac 500 položiek.
-- Normalizácia (IČO na 8 číslic, DIČ z IČ DPH, kľúč názvu) sa robí v
-- src/lib/faktero/fs-zoznamy.ts; tu sa porovnáva len rovnosťou.
create or replace function public.fs_partneri(_p jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with z as (
    select
      max(aktivna_verzia) filter (where zoznam = 'ds_dph_iban') v_iban,
      max(aktivna_verzia) filter (where zoznam = 'ds_iz_ran') v_ids,
      max(aktivna_verzia) filter (where zoznam = 'ds_dsdd') v_dlh,
      max(aktivna_verzia) filter (where zoznam = 'ds_dphs') v_dphs,
      max(aktivna_verzia) filter (where zoznam = 'ds_dphz') v_dphz,
      max(aktivna_verzia) filter (where zoznam = 'ds_dphv') v_dphv
    from fs_zoznamy
  ),
  p as (
    select
      e->>'k' as k,
      nullif(e->>'ico', '') as ico,
      nullif(e->>'dic', '') as dic,
      nullif(e->>'nazov', '') as nazov,
      nullif(e->>'psc', '') as psc
    from jsonb_array_elements(case when jsonb_typeof(_p) = 'array' then _p else '[]'::jsonb end) e
    limit 500
  )
  select jsonb_build_object(
    'zoznamy', (
      select coalesce(jsonb_object_agg(zoznam, jsonb_build_object(
        'datum', datum_zoznamu, 'riadkov', riadkov, 'aktivny', aktivna_verzia is not null,
        'skontrolovane_at', skontrolovane_at, 'chyba', chyba)), '{}'::jsonb)
      from fs_zoznamy
    ),
    'partneri', coalesce(jsonb_agg(jsonb_build_object(
      'k', p.k,
      'dph', (
        select jsonb_build_object('druh', r.hodnota, 'od', r.datum, 'ic_dph', 'SK' || r.dic)
          from fs_zaznamy r
         where r.zoznam = 'ds_dphs' and r.verzia = z.v_dphs
           and ((p.dic is not null and r.dic = p.dic) or (p.dic is null and p.ico is not null and r.ico = p.ico))
         order by (r.dic = p.dic) desc nulls last
         limit 1
      ),
      'ucty', (
        select coalesce(jsonb_agg(distinct r.kluc), '[]'::jsonb)
          from fs_zaznamy r
         where r.zoznam = 'ds_dph_iban' and r.verzia = z.v_iban
           and ((p.dic is not null and r.dic = p.dic) or (p.dic is null and p.ico is not null and r.ico = p.ico))
      ),
      'ids', (
        select r.hodnota
          from fs_zaznamy r
         where r.zoznam = 'ds_iz_ran' and r.verzia = z.v_ids
           and ((p.dic is not null and r.dic = p.dic) or (p.ico is not null and r.ico = p.ico))
         order by (r.dic = p.dic) desc nulls last
         limit 1
      ),
      'dlznik', (
        select jsonb_agg(jsonb_build_object('nazov', r.nazov, 'suma', r.suma, 'obec', r.obec, 'psc', r.hodnota))
          from fs_zaznamy r
         where r.zoznam = 'ds_dsdd' and r.verzia = z.v_dlh
           and p.nazov is not null and r.kluc = p.nazov
           and (p.psc is null or r.hodnota = p.psc)
      ),
      'zrusenie', (
        select jsonb_build_object('rok', r.hodnota, 'zverejnene', r.datum)
          from fs_zaznamy r
         where r.zoznam = 'ds_dphz' and r.verzia = z.v_dphz
           and ((p.dic is not null and r.dic = p.dic) or (p.dic is null and p.ico is not null and r.ico = p.ico))
         order by r.datum desc nulls last
         limit 1
      ),
      'vymazany', (
        select max(r.datum)
          from fs_zaznamy r
         where r.zoznam = 'ds_dphv' and r.verzia = z.v_dphv
           and ((p.dic is not null and r.dic = p.dic) or (p.dic is null and p.ico is not null and r.ico = p.ico))
      )
    )), '[]'::jsonb)
  )
  from p cross join z;
$$;

revoke execute on function public.fs_partneri(jsonb) from public;
grant execute on function public.fs_partneri(jsonb) to authenticated, service_role;
