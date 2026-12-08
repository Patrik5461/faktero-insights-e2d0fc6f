-- Sociálna poisťovňa — B2B API pre zamestnávateľa (odvádzateľa poistného) a SZČO.
-- Čisto aditívne: nové tabuľky, funkcie a kľúč v trezore. Nič existujúce sa nemení.
--
-- Zapisuje len server servisným kľúčom po overPristup (oblasť „zamestnanci“;
-- pripojenie len správca firmy). Prihlásený člen firmy smie len čítať, a to iba
-- nezávadné stĺpce. OFFLINE token aj obsah odoslaných dokumentov (rodné čísla)
-- sú šifrované pgcrypto kľúčom z Vaultu (`socpoist_key`) a klient k nim nemá
-- právo vôbec — odšifruje ich len servisná rola cez funkcie nižšie.
-- Migrácia je idempotentná.

-- ── Kľúč v trezore ─────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'socpoist_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'socpoist_key',
      'Kľúč pre pgp_sym_encrypt OFFLINE tokenu Sociálnej poisťovne a odoslaných dokumentov');
  end if;
end $$;

create or replace function public.socpoist_key()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'socpoist_key' limit 1;
$$;
revoke all on function public.socpoist_key() from public, anon, authenticated;

-- ── Pripojenie firmy ───────────────────────────────────────────────────────
create table if not exists public.sp_pripojenia (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  -- Variabilný symbol zamestnávateľa (IČZ v API) — 10 číslic, ako v XSD SP (ICType).
  vs text check (vs is null or vs ~ '^[0-9]{10}$'),
  -- Kód registra pre Register SZČO (kodReg).
  kod_reg_szco text check (kod_reg_szco is null or kod_reg_szco ~ '^[A-Za-z0-9_-]{1,40}$'),
  token_enc bytea,
  -- Posledné 4 znaky tokenu na rozlíšenie v UI.
  token_koniec text,
  token_vydany_at timestamptz,
  token_plati_do timestamptz,
  token_pouzity_at timestamptz,
  token_vlozeny_at timestamptz,
  token_vlozil uuid references auth.users(id) on delete set null,
  -- nove = vložený, neoverený; ok = posledné volanie prešlo; chyba = SP nedostupná / iná chyba; token = token odmietnutý.
  stav text not null default 'nove' check (stav in ('nove', 'ok', 'chyba', 'token')),
  posledna_chyba text,
  ping_at timestamptz,
  ping_ok_at timestamptz,
  auto_sync boolean not null default true,
  sync_stav text not null default 'necinne' check (sync_stav in ('necinne', 'prebieha', 'ok', 'chyba', 'ciastocne')),
  sync_zacate_at timestamptz,
  sync_at timestamptz,
  sync_chyba text,
  -- Súhrn saldokonta: kladné = nedoplatok, záporné = preplatok.
  saldo numeric(14, 2),
  saldo_at timestamptz,
  chyby_pocet integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sp_pripojenia_cron_idx on public.sp_pripojenia (sync_at nulls first) where auto_sync and token_enc is not null;
drop trigger if exists trg_sp_pripojenia_updated_at on public.sp_pripojenia;
create trigger trg_sp_pripojenia_updated_at before update on public.sp_pripojenia
  for each row execute function public.set_updated_at();

-- ── Lokálna kópia údajov zo SP (obrazovky nečakajú na SP) ───────────────────
-- druh: saldokonto, chyby_registracie, registracia_zamestnavatela, pocty_zamestnancov,
-- register_zamestnancov, mv, vpp, eldp, epn, epn_oznamenia, nd, nd_oznamenia, szco, detail:*.
create table if not exists public.sp_cache (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  druh text not null check (char_length(druh) between 2 and 60),
  kluc text not null default '' check (char_length(kluc) <= 120),
  data jsonb not null default '{}'::jsonb,
  stiahnute_at timestamptz not null default now(),
  unique (company_id, druh, kluc)
);
create index if not exists sp_cache_firma_idx on public.sp_cache (company_id, druh, stiahnute_at desc);

-- ── Odoslané dokumenty (audit + idempotencia) ──────────────────────────────
create table if not exists public.sp_odoslane (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  druh text not null check (druh in ('rlfo', 'mvvpp', 'eldp', 'up', 'pdgp', 'opln', 'szco', 'oznamenie_epn', 'oznamenie_nd')),
  nazov text not null default '' check (char_length(nazov) <= 300),
  employee_id uuid references public.employees(id) on delete set null,
  obdobie text,
  zdroj text not null default 'subor' check (zdroj in ('formular', 'subor')),
  -- SHA-256 obsahu — ten istý dokument sa neodošle dvakrát.
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  obsah_enc bytea,
  velkost integer,
  -- Súhrn bez osobných údajov (počet riadkov, poistné spolu, typ RL…).
  suhrn jsonb not null default '{}'::jsonb,
  -- odosiela = beží; prijate = SP prijala (imported); zamietnute = SP vrátila chyby;
  -- chyba = nedoručené (dá sa zopakovať); neiste = SP odpovedala 500, nevieme, či prijala.
  stav text not null default 'odosiela' check (stav in ('odosiela', 'prijate', 'zamietnute', 'chyba', 'neiste')),
  odpoved jsonb,
  chyba text,
  cislo_dokumentu_ezu text,
  pokusy integer not null default 0,
  odoslal uuid references auth.users(id) on delete set null,
  odoslane_at timestamptz,
  dokoncene_at timestamptz,
  -- Neskôr stiahnutý stav spracovania v SP (stav akceptovania/spracovania, chyby).
  stav_sp jsonb,
  stav_sp_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sp_odoslane_firma_idx on public.sp_odoslane (company_id, created_at desc);
create index if not exists sp_odoslane_zamestnanec_idx on public.sp_odoslane (employee_id) where employee_id is not null;
create index if not exists sp_odoslane_odoslal_idx on public.sp_odoslane (odoslal) where odoslal is not null;
-- Ten istý obsah môže byť naraz len raz rozbehnutý alebo prijatý (dvojklik, dve okná, opakovanie).
create unique index if not exists sp_odoslane_jedinecne_idx on public.sp_odoslane (company_id, druh, hash)
  where stav in ('odosiela', 'prijate', 'neiste');
drop trigger if exists trg_sp_odoslane_updated_at on public.sp_odoslane;
create trigger trg_sp_odoslane_updated_at before update on public.sp_odoslane
  for each row execute function public.set_updated_at();

-- ── Odoslané e-mailové upozornenia (raz na druh a termín) ───────────────────
create table if not exists public.sp_upozornenia (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  druh text not null,
  termin text not null,
  prijemca text,
  pocet integer not null default 1,
  created_at timestamptz not null default now(),
  unique (company_id, druh, termin)
);

-- ── RLS ────────────────────────────────────────────────────────────────────
alter table public.sp_pripojenia enable row level security;
alter table public.sp_cache enable row level security;
alter table public.sp_odoslane enable row level security;
alter table public.sp_upozornenia enable row level security;

drop policy if exists "clenovia citaju sp pripojenie" on public.sp_pripojenia;
create policy "clenovia citaju sp pripojenie" on public.sp_pripojenia for select to authenticated
  using (public.is_company_member(company_id, (select auth.uid())));
drop policy if exists "clenovia citaju sp cache" on public.sp_cache;
create policy "clenovia citaju sp cache" on public.sp_cache for select to authenticated
  using (public.is_company_member(company_id, (select auth.uid())));
drop policy if exists "clenovia citaju sp odoslane" on public.sp_odoslane;
create policy "clenovia citaju sp odoslane" on public.sp_odoslane for select to authenticated
  using (public.is_company_member(company_id, (select auth.uid())));
-- sp_upozornenia: žiadna politika pre authenticated — len servisná rola.

drop policy if exists "mfa ak je zapnute" on public.sp_pripojenia;
create policy "mfa ak je zapnute" on public.sp_pripojenia as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
drop policy if exists "mfa ak je zapnute" on public.sp_cache;
create policy "mfa ak je zapnute" on public.sp_cache as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
drop policy if exists "mfa ak je zapnute" on public.sp_odoslane;
create policy "mfa ak je zapnute" on public.sp_odoslane as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Vlastný prístup: oblasť „zamestnanci“ (pamäť faktero-vlastny-pristup).
select public.vlastny_pristup_politiky_na('sp_pripojenia', 'company_id', 'zamestnanci');
select public.vlastny_pristup_politiky_na('sp_cache', 'company_id', 'zamestnanci');
select public.vlastny_pristup_politiky_na('sp_odoslane', 'company_id', 'zamestnanci');

-- ── Práva (nová tabuľka bez GRANT vracia permission denied; PUBLIC odobrať) ─
revoke all on public.sp_pripojenia from anon, public, authenticated;
revoke all on public.sp_cache from anon, public, authenticated;
revoke all on public.sp_odoslane from anon, public, authenticated;
revoke all on public.sp_upozornenia from anon, public, authenticated;
-- Šifrovaný token medzi stĺpcami nie je — select("*") z klienta skončí permission denied.
grant select (id, company_id, vs, kod_reg_szco, token_koniec, token_vydany_at, token_plati_do,
  token_pouzity_at, token_vlozeny_at, stav, posledna_chyba, ping_at, ping_ok_at, auto_sync,
  sync_stav, sync_zacate_at, sync_at, sync_chyba, saldo, saldo_at, chyby_pocet, created_at, updated_at)
  on public.sp_pripojenia to authenticated;
-- Kópia zo SP obsahuje rodné čísla — klient ju číta len cez server (overPristup), nie priamo.
grant select (id, company_id, druh, nazov, employee_id, obdobie, zdroj, hash, velkost, suhrn, stav,
  odpoved, chyba, cislo_dokumentu_ezu, pokusy, odoslal, odoslane_at, dokoncene_at, stav_sp, stav_sp_at,
  created_at, updated_at)
  on public.sp_odoslane to authenticated;
grant all on public.sp_pripojenia to service_role;
grant all on public.sp_cache to service_role;
grant all on public.sp_odoslane to service_role;
grant all on public.sp_upozornenia to service_role;

-- ── Šifrovanie (len servisná rola; server volá po overPristup) ─────────────
create or replace function public.sp_uloz_token(_company_id uuid, _token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  update public.sp_pripojenia
     set token_enc = case when _token is null or btrim(_token) = '' then null
                          else pgp_sym_encrypt(btrim(_token), public.socpoist_key()) end
   where company_id = _company_id;
end;
$$;

create or replace function public.sp_token(_company_id uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select case when token_enc is null then null else pgp_sym_decrypt(token_enc, public.socpoist_key()) end
    from public.sp_pripojenia where company_id = _company_id;
$$;

create or replace function public.sp_uloz_obsah(_id uuid, _obsah text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  update public.sp_odoslane
     set obsah_enc = case when _obsah is null then null else pgp_sym_encrypt(_obsah, public.socpoist_key()) end
   where id = _id;
end;
$$;

create or replace function public.sp_obsah(_id uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select case when obsah_enc is null then null else pgp_sym_decrypt(obsah_enc, public.socpoist_key()) end
    from public.sp_odoslane where id = _id;
$$;

revoke all on function public.sp_uloz_token(uuid, text) from public, anon, authenticated;
revoke all on function public.sp_token(uuid) from public, anon, authenticated;
revoke all on function public.sp_uloz_obsah(uuid, text) from public, anon, authenticated;
revoke all on function public.sp_obsah(uuid) from public, anon, authenticated;
grant execute on function public.sp_uloz_token(uuid, text) to service_role;
grant execute on function public.sp_token(uuid) to service_role;
grant execute on function public.sp_uloz_obsah(uuid, text) to service_role;
grant execute on function public.sp_obsah(uuid) to service_role;
