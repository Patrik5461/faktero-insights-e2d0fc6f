-- Číslo faktúry bez znakov navyše na začiatku a na konci (Jarmila 16. 12. 2026:
-- PALIERA „´FA20260012“ — ručne prepísané číslo so znakom ´). Jedno miesto pre
-- všetky cesty zápisu (formulár, appka, API, import): spúšťač odstráni znaky,
-- ktoré nie sú písmeno ani číslica, z okrajov čísla. Vnútri čísla (FA/2026-1)
-- sa nemení nič. Existujúce čísla sa neprepisujú (už ich majú odberatelia).

create or replace function public.cislo_faktury_bez_okrajovych_znakov()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.invoice_number is not null and (tg_op = 'INSERT' or new.invoice_number is distinct from old.invoice_number) then
    new.invoice_number := regexp_replace(new.invoice_number, '^[^[:alnum:]]+|[^[:alnum:]]+$', '', 'g');
  end if;
  return new;
end
$$;

drop trigger if exists aaa_cislo_faktury_bez_znakov on public.invoices;
create trigger aaa_cislo_faktury_bez_znakov
  before insert or update of invoice_number on public.invoices
  for each row execute function public.cislo_faktury_bez_okrajovych_znakov();
