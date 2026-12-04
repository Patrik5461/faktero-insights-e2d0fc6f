-- FAK-689: odpoveď na prijatú eFaktúru (Peppol Invoice Response cez ePošták).
--
-- 1) efaktura_odpovede — jedna odpoveď na prijatú eFaktúru (posledný stav +
--    história). Zapisuje LEN server (service_role); členovia firmy s právom
--    čítať doklady ju len čítajú.
-- 2) purchase_invoices.efaktura_schvalenie — príznak schválenia na prijatej
--    faktúre: 'caka' a 'odmietnuta' blokujú zaúčtovanie (aj autopilot), export
--    do Pohody a hromadný príkaz. Meniť ho smie len server — prehliadač ho
--    zmeniť nevie (spúšťač ponechá pôvodnú hodnotu).
-- 3) efaktura_profiles.prijem_schvalit — nastavenie „Prijaté eFaktúry najprv
--    schváliť“ (predvolene vypnuté).

-- ─── 1) Odpovede ─────────────────────────────────────────────────────────────
create table if not exists public.efaktura_odpovede (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  received_id uuid not null references public.efaktura_received_documents(id) on delete cascade,
  purchase_invoice_id uuid references public.purchase_invoices(id) on delete set null,
  stav text not null check (stav in ('accepted', 'rejected', 'paid')),
  dovod text check (dovod is null or char_length(dovod) <= 500),
  -- false = schválené len vo Fakteri, dodávateľovi nič neodišlo
  odoslat boolean not null default true,
  dorucenie text not null check (dorucenie in ('sent', 'queued', 'failed', 'neodoslane')),
  chyba text,
  peppol_message_id text,
  epostak_document_id text,
  odoslana_at timestamptz,
  odpovedal uuid references auth.users(id) on delete set null,
  historia jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint efaktura_odpovede_received_uq unique (received_id)
);

create index if not exists efaktura_odpovede_firma_idx
  on public.efaktura_odpovede (company_id, updated_at desc);
create index if not exists efaktura_odpovede_prijata_idx
  on public.efaktura_odpovede (purchase_invoice_id);

alter table public.efaktura_odpovede enable row level security;

-- Čítať smú členovia firmy; zapisuje len service_role (serverová funkcia).
revoke all on public.efaktura_odpovede from public, anon, authenticated;
grant select on public.efaktura_odpovede to authenticated;
grant all on public.efaktura_odpovede to service_role;

drop policy if exists "clenovia citaju efaktura_odpovede" on public.efaktura_odpovede;
create policy "clenovia citaju efaktura_odpovede" on public.efaktura_odpovede
  for select to authenticated
  using (is_company_member(company_id, (select auth.uid())));

drop policy if exists "mfa ak je zapnute" on public.efaktura_odpovede;
create policy "mfa ak je zapnute" on public.efaktura_odpovede as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Vlastný prístup: oblasť Doklady (oblast citanie/zapis/uprava/mazanie).
select public.vlastny_pristup_politiky_na('efaktura_odpovede', 'company_id', 'doklady');

comment on table public.efaktura_odpovede is
  'Odpoveď odberateľa na prijatú eFaktúru (Peppol Invoice Response: AP/RE/PD) — zapisuje len server.';

-- ─── 2) Príznak na prijatej faktúre ─────────────────────────────────────────
alter table public.purchase_invoices
  add column if not exists efaktura_schvalenie text
  check (efaktura_schvalenie is null or efaktura_schvalenie in ('caka', 'schvalena', 'odmietnuta'));

comment on column public.purchase_invoices.efaktura_schvalenie is
  'Schválenie prijatej eFaktúry: caka/odmietnuta blokujú zaúčtovanie a export; mení len server.';

create index if not exists purchase_invoices_efaktura_caka_idx
  on public.purchase_invoices (company_id)
  where efaktura_schvalenie = 'caka' and deleted_at is null;

-- Prehliadač (authenticated/anon) príznak nezmení: pri úprave ostane pôvodný
-- (blok „caka“/„odmietnuta“ sa nedá obísť priamym zápisom). Pri vložení ho
-- nastaviť smie — zaevidovanie eFaktúry ho dáva hneď do INSERT-u, aby ju
-- autopilot nestihol zaúčtovať; nový príznak môže doklad len zablokovať.
-- Server (service_role) a priame SQL bez JWT smú všetko.
create or replace function public.efaktura_schvalenie_len_server()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    new.efaktura_schvalenie := old.efaktura_schvalenie;
  end if;
  return new;
end;
$$;

drop trigger if exists efaktura_schvalenie_len_server on public.purchase_invoices;
create trigger efaktura_schvalenie_len_server
  before update of efaktura_schvalenie on public.purchase_invoices
  for each row execute function public.efaktura_schvalenie_len_server();

-- ─── 3) Nastavenie príjmu ───────────────────────────────────────────────────
alter table public.efaktura_profiles
  add column if not exists prijem_schvalit boolean not null default false;

comment on column public.efaktura_profiles.prijem_schvalit is
  'Prijaté eFaktúry najprv schváliť — zaevidovaná faktúra sa nezaúčtuje, kým ju niekto neschváli.';

notify pgrst, 'reload schema';
