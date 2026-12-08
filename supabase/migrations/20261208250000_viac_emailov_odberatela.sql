-- Viac e-mailov pri odberateľovi (Timotea, 8. 12. 2026).
--
-- `customers.email` ostáva hlavná adresa (eFaktúra, portál, prihlasovanie).
-- Ďalšie adresy sú v `customers.dalsie_emaily` ako pole
--   [{ "email": "uctaren@firma.sk", "poznamka": "účtovníctvo", "na_fakture": true }]
-- Stĺpec namiesto samostatnej tabuľky: adresy sa vždy čítajú a ukladajú spolu
-- s kontaktom (jeden formulár, jeden zápis, import aj API), nikde sa podľa nich
-- nehľadá a nová tabuľka by potrebovala vlastné RLS, politiky vlastného prístupu
-- a GRANT. Nový stĺpec existujúcej tabuľky dedí jej práva aj politiky.
--
-- Faktúra a cenová ponuka si pri vystavení pamätajú adresy označené „Uviesť na
-- faktúre“ (`customer_emaily_na_doklade`) — ako ostatné `customer_*`, aby zmena
-- v adresári nezmenila už vystavený doklad. Staré doklady majú '{}' a PDF sa
-- im nemení.

-- 1) Kontrola formátu ------------------------------------------------------
create or replace function public.faktero_dalsie_emaily_platne(p jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  -- CASE, aby sa dĺžka ani prvky nečítali z niečoho, čo pole nie je (chyba).
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 20 then false
    else not exists (
       select 1
       from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'object'
          or coalesce(jsonb_typeof(e -> 'email'), '') <> 'string'
          or length(e ->> 'email') > 254
          or (e ->> 'email') !~* '^[^[:space:]@,;<>"()]+@[^[:space:]@,;<>"()]+\.[^[:space:]@,;<>"().]{2,}$'
          or (e ? 'poznamka' and jsonb_typeof(e -> 'poznamka') not in ('string', 'null'))
          or length(coalesce(e ->> 'poznamka', '')) > 100
          or (e ? 'na_fakture' and jsonb_typeof(e -> 'na_fakture') <> 'boolean')
     )
  end
$$;

-- 2) Adresár ---------------------------------------------------------------
alter table public.customers
  add column if not exists dalsie_emaily jsonb not null default '[]'::jsonb;

alter table public.customers
  drop constraint if exists customers_dalsie_emaily_platne;
alter table public.customers
  add constraint customers_dalsie_emaily_platne
  check (public.faktero_dalsie_emaily_platne(dalsie_emaily));

comment on column public.customers.dalsie_emaily is
  'Ďalšie e-maily kontaktu: [{email, poznamka, na_fakture}]. Hlavný ostáva v email.';

-- 3) Kópia na doklade ------------------------------------------------------
alter table public.invoices
  add column if not exists customer_emaily_na_doklade text[] not null default '{}'::text[];
alter table public.quotes
  add column if not exists customer_emaily_na_doklade text[] not null default '{}'::text[];

alter table public.invoices drop constraint if exists invoices_customer_emaily_na_doklade_pocet;
alter table public.invoices
  add constraint invoices_customer_emaily_na_doklade_pocet
  check (cardinality(customer_emaily_na_doklade) <= 20);
alter table public.quotes drop constraint if exists quotes_customer_emaily_na_doklade_pocet;
alter table public.quotes
  add constraint quotes_customer_emaily_na_doklade_pocet
  check (cardinality(customer_emaily_na_doklade) <= 20);

comment on column public.invoices.customer_emaily_na_doklade is
  'Kópia ďalších e-mailov odberateľa označených „Uviesť na faktúre“ z chvíle vystavenia.';
comment on column public.quotes.customer_emaily_na_doklade is
  'Kópia ďalších e-mailov odberateľa označených „Uviesť na faktúre“ z chvíle vystavenia.';

/*
  Kópiu robí spúšťač, nie každé miesto, ktoré doklad zakladá (web, rýchla
  faktúra, appka, API, opakovaná, z ponuky, klon, objednávka…):
    - INSERT: keď doklad nesie odberateľa z adresára a kópiu nikto nevyplnil,
    - UPDATE: keď sa zmení odberateľ (Opraviť faktúru → iný z adresára)
      a kópiu nikto nezmenil.
  SECURITY INVOKER — číta adresár s právami toho, kto zapisuje (RLS), a len
  kontakt tej istej firmy.
*/
create or replace function public.faktero_emaily_odberatela_na_doklad()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  _emaily text[];
begin
  if tg_op = 'UPDATE' then
    if new.customer_id is not distinct from old.customer_id
       or new.customer_emaily_na_doklade is distinct from old.customer_emaily_na_doklade then
      return new;
    end if;
  elsif coalesce(cardinality(new.customer_emaily_na_doklade), 0) > 0 then
    return new;
  end if;

  if new.customer_id is null then
    new.customer_emaily_na_doklade := '{}'::text[];
    return new;
  end if;

  select coalesce(array_agg(e ->> 'email' order by o), '{}'::text[])
    into _emaily
  from public.customers c
  cross join lateral jsonb_array_elements(c.dalsie_emaily) with ordinality as x(e, o)
  where c.id = new.customer_id
    and c.company_id = new.company_id
    and coalesce((e ->> 'na_fakture')::boolean, false)
    and lower(e ->> 'email') is distinct from lower(coalesce(c.email, ''));

  new.customer_emaily_na_doklade := coalesce(_emaily[1:20], '{}'::text[]);
  return new;
end
$$;

drop trigger if exists invoices_emaily_odberatela on public.invoices;
create trigger invoices_emaily_odberatela
  before insert or update of customer_id on public.invoices
  for each row execute function public.faktero_emaily_odberatela_na_doklad();

drop trigger if exists quotes_emaily_odberatela on public.quotes;
create trigger quotes_emaily_odberatela
  before insert or update of customer_id on public.quotes
  for each row execute function public.faktero_emaily_odberatela_na_doklad();

-- Spúšťaciu funkciu nemá kto volať cez /rest/v1/rpc (trigger sa volať nedá),
-- ale PUBLIC ju dostal automaticky — odoberieme ho (faktero-supabase-public-grant).
revoke execute on function public.faktero_emaily_odberatela_na_doklad() from public, anon, authenticated;
-- Kontrola formátu je čistá funkcia bez prístupu k dátam; CHECK ju volá pri
-- zápise každého používateľa, preto EXECUTE ostáva.
