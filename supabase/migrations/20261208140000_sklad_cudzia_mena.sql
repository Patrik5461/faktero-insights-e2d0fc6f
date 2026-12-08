-- Sklad: príjem z dodacieho listu v cudzej mene.
--
-- Sklad sa oceňuje váženou nákupnou cenou v domácej mene firmy (SK EUR,
-- CZ CZK). Dodací list v inej mene sa preto prepočíta kurzom (CZ ČNB k dátumu
-- dodania, SK ECB z predošlého dňa) a do `unit_price` / `unit_cost` /
-- `total_value` ide cena v domácej mene. Pôvodná mena, cena a kurz ostávajú
-- na pohybe, aby sa dalo ukázať, z čoho prepočet vznikol.
--
-- Pohyb v mene firmy má tieto stĺpce prázdne (NULL) — staré pohyby sa nemenia.

alter table public.stock_movements
  add column if not exists currency text,
  add column if not exists unit_price_currency numeric(18,5),
  add column if not exists exchange_rate numeric(18,6),
  add column if not exists exchange_rate_date date,
  add column if not exists exchange_rate_source text;

comment on column public.stock_movements.currency is
  'Mena dokladu (ISO 4217), keď sa líši od meny firmy; NULL = pohyb v mene firmy.';
comment on column public.stock_movements.unit_price_currency is
  'Jednotková cena v mene dokladu (currency). unit_price/unit_cost sú v mene firmy.';
comment on column public.stock_movements.exchange_rate is
  'Kurz v zápise banky krajiny firmy: SK ECB „X za 1 EUR“, CZ ČNB „CZK za 1 X“.';
comment on column public.stock_movements.exchange_rate_date is
  'Deň, ku ktorému banka kurz vyhlásila.';
comment on column public.stock_movements.exchange_rate_source is
  'Zdroj kurzu: ecb, cnb, bmf, ecb_predbezne, ecb_tageskurs.';

alter table public.stock_movements
  drop constraint if exists stock_movements_cudzia_mena_chk;
alter table public.stock_movements
  add constraint stock_movements_cudzia_mena_chk check (
    currency is null
    or (
      currency ~ '^[A-Z]{3}$'
      and exchange_rate is not null
      and exchange_rate > 0
      and exchange_rate_date is not null
    )
  );

alter table public.stock_items
  add column if not exists last_purchase_currency text,
  add column if not exists last_purchase_price_currency numeric(18,5);

comment on column public.stock_items.last_purchase_currency is
  'Mena posledného príjmu, keď bol v cudzej mene; NULL = posledný príjem v mene firmy.';
comment on column public.stock_items.last_purchase_price_currency is
  'Posledná nákupná cena v mene dokladu (last_purchase_currency).';

-- Prepočet váženej ceny: po novom si karta pamätá aj pôvodnú menu a cenu
-- posledného príjmu. Príjem v mene firmy ich vynuluje, aby na karte
-- nesvietila stará eurová cena po korunovom príjme. Zvyšok je bezo zmeny.
create or replace function public.trg_stock_movement_recalc_avg()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  _pre_qty numeric;
  _delta numeric;
  _current_avg numeric;
  _cost numeric;
  _new_avg numeric;
begin
  if new.type <> 'prijem' then
    return new;
  end if;

  _delta := abs(new.quantity);
  _cost := coalesce(new.unit_cost, new.unit_price);

  select coalesce(sum(
           case
             when type in ('prijem','dobropis') then abs(quantity)
             when type in ('vydaj','faktura')   then -abs(quantity)
             else quantity
           end), 0)
    into _pre_qty
    from public.stock_movements
   where stock_item_id = new.stock_item_id
     and id <> new.id;

  select avg_purchase_price into _current_avg
    from public.stock_items where id = new.stock_item_id;

  if _pre_qty <= 0 then
    -- Príjem po nulovom alebo zápornom stave: skutočná obstarávacia cena sa
    -- stáva váženou.
    _new_avg := _cost;
  else
    _new_avg := round(
      ((_pre_qty * coalesce(_current_avg, 0) + _delta * _cost) / (_pre_qty + _delta))::numeric,
      5
    );
  end if;

  update public.stock_items
     set avg_purchase_price = round(_new_avg::numeric, 5),
         last_purchase_price = _cost,
         last_purchase_currency = new.currency,
         last_purchase_price_currency = case when new.currency is null then null
                                             else new.unit_price_currency end,
         purchase_price = case
           when coalesce(purchase_price, 0) = 0 and coalesce(_cost, 0) > 0 then _cost
           else purchase_price
         end
   where id = new.stock_item_id;

  return new;
end
$function$;

notify pgrst, 'reload schema';
