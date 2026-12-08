-- Objednávky u dodávateľov v cudzej mene.
--
-- `purchase_orders.currency` existuje od začiatku, ale s predvolenou hodnotou
-- 'EUR' — objednávka českej firmy (ceny v korunách) sa tak zapísala ako
-- eurová. Odteraz server menu zapisuje vždy (zvolená, inak mena firmy) a
-- spúšťač doplní menu firmy, keď ju nikto nepošle. Ceny položiek
-- (`purchase_order_items.unit_price`) sú v mene objednávky; na sklad sa pri
-- prijatí prepočítajú kurzom k dátumu prijatia (ako dodací list).

-- Domáca mena firmy podľa krajiny — to isté pravidlo ako `domacaMena` v kurzy.ts.
create or replace function public.mena_firmy(_company_id uuid)
 returns text
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select case
           when upper(trim(coalesce(c.country, ''))) ~ '^(CZ|CZE|ČESK|CESK|CZECH)' then 'CZK'
           else 'EUR'
         end
    from public.companies c
   where c.id = _company_id
$function$;

revoke all on function public.mena_firmy(uuid) from public;
grant execute on function public.mena_firmy(uuid) to service_role;

alter table public.purchase_orders alter column currency drop default;

create or replace function public.trg_purchase_orders_mena()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.currency is null or trim(new.currency) = '' then
    new.currency := coalesce(public.mena_firmy(new.company_id), 'EUR');
  end if;
  new.currency := upper(trim(new.currency));
  return new;
end
$function$;

revoke all on function public.trg_purchase_orders_mena() from public;

drop trigger if exists purchase_orders_mena on public.purchase_orders;
create trigger purchase_orders_mena
  before insert or update of currency on public.purchase_orders
  for each row execute function public.trg_purchase_orders_mena();

-- Objednávky českých firiem so starou predvolenou 'EUR' boli v skutočnosti
-- v korunách (formulár menu nemal a ceny písal v mene firmy). K 8. 12. 2026
-- v databáze žiadna objednávka nie je, takže sa nič nemení.
update public.purchase_orders po
   set currency = 'CZK'
  from public.companies c
 where c.id = po.company_id
   and po.currency = 'EUR'
   and upper(trim(coalesce(c.country, ''))) ~ '^(CZ|CZE|ČESK|CESK|CZECH)';

alter table public.purchase_orders
  drop constraint if exists purchase_orders_currency_chk;
alter table public.purchase_orders
  add constraint purchase_orders_currency_chk check (currency ~ '^[A-Z]{3}$');

comment on column public.purchase_orders.currency is
  'Mena objednávky (ISO 4217); ceny položiek sú v nej. Pri prijatí na sklad sa prepočítajú kurzom k dátumu prijatia.';

notify pgrst, 'reload schema';
