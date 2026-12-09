-- Vzhľad faktúry a jazyk dokladov (Tony 9. 12. 2026).
--
-- 1) companies.invoice_vzhlad — klasicky | moderny | kompaktny.
--    Existujúce firmy dostanú NULL a kód ho kreslí ako „moderny“ — to je
--    dnešný vzhľad (farba akcentu, rámik „Spolu k úhrade“) bez zelenej čiary
--    hore, takže sa im zmení čo najmenej. Nové firmy dostanú predvolený
--    „klasicky“ (default sa nastavuje až po pridaní stĺpca, takže existujúce
--    riadky ostanú NULL a žiadne dáta sa neprepisujú).
--    faktero_invoice_pdf_hash berie celý riadok firmy, takže zmena vzhľadu
--    sama vynúti nové PDF pri ďalšom otvorení.
alter table public.companies add column if not exists invoice_vzhlad text;
alter table public.companies alter column invoice_vzhlad set default 'klasicky';
alter table public.companies drop constraint if exists companies_invoice_vzhlad_platny;
alter table public.companies add constraint companies_invoice_vzhlad_platny
  check (invoice_vzhlad is null or invoice_vzhlad in ('klasicky', 'moderny', 'kompaktny'));

-- 2) Predvolený jazyk všetkých dokladov firmy. NULL = podľa krajiny firmy.
alter table public.companies add column if not exists invoice_language text;
alter table public.companies drop constraint if exists companies_invoice_language_platny;
alter table public.companies add constraint companies_invoice_language_platny
  check (invoice_language is null or invoice_language in ('sk', 'cs', 'en', 'de', 'hu'));

-- 3) Jazyk na cenovej ponuke a opakovanej faktúre (faktúra ho už má).
alter table public.quotes add column if not exists language text;
alter table public.recurring_invoices add column if not exists language text;

-- 4) Doklad založený bez jazyka (API, MCP, opakovaná faktúra, prevod ponuky,
--    import) dostane jazyk odberateľa, inak jazyk firmy. Keď nemá ani jeden,
--    ostane NULL a rozhodne krajina firmy v kóde (predvolenyJazykFirmy).
--    Ručne zvolený jazyk (new.language vyplnený) sa nikdy neprepisuje.
create or replace function public.faktero_predvoleny_jazyk_dokladu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  j text;
begin
  if coalesce(btrim(new.language), '') <> '' then
    return new;
  end if;
  if new.customer_id is not null then
    select c.invoice_language into j
      from public.customers c
     where c.id = new.customer_id and c.company_id = new.company_id;
  end if;
  if coalesce(j, '') = '' then
    select f.invoice_language into j from public.companies f where f.id = new.company_id;
  end if;
  if coalesce(j, '') <> '' then
    new.language := j;
  end if;
  return new;
end;
$$;

revoke execute on function public.faktero_predvoleny_jazyk_dokladu() from public, anon, authenticated;

drop trigger if exists faktero_predvoleny_jazyk_dokladu on public.invoices;
create trigger faktero_predvoleny_jazyk_dokladu
  before insert on public.invoices
  for each row execute function public.faktero_predvoleny_jazyk_dokladu();

drop trigger if exists faktero_predvoleny_jazyk_dokladu on public.quotes;
create trigger faktero_predvoleny_jazyk_dokladu
  before insert on public.quotes
  for each row execute function public.faktero_predvoleny_jazyk_dokladu();

drop trigger if exists faktero_predvoleny_jazyk_dokladu on public.recurring_invoices;
create trigger faktero_predvoleny_jazyk_dokladu
  before insert on public.recurring_invoices
  for each row execute function public.faktero_predvoleny_jazyk_dokladu();
