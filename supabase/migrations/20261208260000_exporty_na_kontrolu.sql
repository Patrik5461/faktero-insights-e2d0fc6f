-- Doklady po exporte do účtovníctva ostávajú v zozname, kým ich používateľ
-- neprejde (Timotea, schválené Patrikom 8. 12. 2026). Pamätá sa na serveri
-- pre používateľa a firmu — účtovníčka môže kontrolu dokončiť na inom počítači.
--
-- Jeden riadok = jeden doklad z exportu. `skontrolovane_at` nastaví fajka
-- v riadku alebo otvorenie detailu; „Skryť skontrolované“ riadky zmaže.

create table if not exists public.exporty_na_kontrolu (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  -- vystavena = vydané faktúry, prijata = prijaté faktúry, doklad = bločky
  druh text not null check (druh in ('vystavena', 'prijata', 'doklad')),
  doklad_id uuid not null,
  exportovane_at timestamptz not null default now(),
  export_job_id uuid,
  skontrolovane_at timestamptz,
  primary key (user_id, druh, doklad_id)
);

create index if not exists exporty_na_kontrolu_firma
  on public.exporty_na_kontrolu (user_id, company_id, druh);
create index if not exists exporty_na_kontrolu_company_id
  on public.exporty_na_kontrolu (company_id);

alter table public.exporty_na_kontrolu enable row level security;

create policy "vlastne" on public.exporty_na_kontrolu for all to authenticated
  using (user_id = (select auth.uid()) and is_company_member(company_id, (select auth.uid())))
  with check (user_id = (select auth.uid()) and is_company_member(company_id, (select auth.uid())));

create policy "mfa ak je zapnute" on public.exporty_na_kontrolu as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));

-- Nová tabuľka práva nedostane sama (pozri partners) a PUBLIC/anon ich mať nesmie.
revoke all on public.exporty_na_kontrolu from public, anon;
grant select, insert, update, delete on public.exporty_na_kontrolu to authenticated;
grant all on public.exporty_na_kontrolu to service_role;
