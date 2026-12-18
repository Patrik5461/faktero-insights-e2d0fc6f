-- NEAPLIKOVANÉ — aplikuje hlavný agent až po nasadení kódu (kód volá RPC
-- prepocitaj_vybavenie_objednavky a zapisuje invoice_items.sales_order_item_id).
--
-- Prijaté objednávky od odberateľov — rezervácie a vybavenie (audit 2026-12-17).
--
-- 1. Rezervácie z objednávky nikdy nevznikli: check povoľoval len
--    quote/order/invoice_deferred/manual a kód zapisoval 'sales_order' bez
--    kontroly chyby. Pridáva sa 'sales_order'.
-- 2. invoice_items.sales_order_item_id — riadok faktúry vie, ktorú položku
--    objednávky vybavuje (párovanie podľa id, nie podľa názvu).
-- 3. Vybavenie (invoiced_quantity) a stav objednávky počíta databáza zo
--    skutočných faktúr: len ostrá faktúra (type = 'regular') vo vystavenom
--    stave (status issued / sent / paid / overdue — enum invoice_status), nie
--    zmazaná (deleted_at), nie stornovaná (cancelled_at). Koncept (draft) ani
--    storno (cancelled) sa NErátajú — koncept nesmie uvoľniť rezerváciu ani
--    zamknúť objednávku (code-review 18. 12. 2026). Zálohová,
--    dobropis, ťarchopis ani daňový doklad k platbe vybavenie neposúvajú.
--    Riadky bez sales_order_item_id (staršie faktúry, ručne pridané) sa
--    párujú záložne podľa product_id|name ako doteraz.
--    Prepočet spúšťajú zmeny na invoices aj invoice_items — zmazanie, storno
--    alebo obnovenie faktúry z ľubovoľnej obrazovky či z API vráti vybavenie.
-- 4. Rezervácie tovaru drží databáza v súlade s objednávkou: potvrdená
--    (aj čiastočne vybavená) s reserve_stock má na každú skladovú kartu
--    jednu aktívnu rezerváciu = objednané − vyfakturované, zaokrúhlené na
--    3 desatinné miesta (stock_reservations.quantity je numeric(12,3) > 0).
--    Zostatok po zaokrúhlení ≤ 0 → fulfilled, zrušená / koncept / zmazaná /
--    bez reserve_stock → cancelled. Firma bez predvoleného skladu: rezerváciu
--    karty nemení (nevznikne, existujúca ostane) — nikdy nie fulfilled.
--    Sklad rezervácie = default_warehouse_id(firma) — ten istý sklad, z ktorého
--    vydáva trg_invoice_stock_sync (objednávka ani skladová karta sklad nemajú).
--    Karta: sales_order_items.stock_item_id, inak karta produktu (nearchivovaná,
--    najstaršia); rezervuje sa len karta s track_stock.
--
-- Spúšťače na invoices/invoice_items prepočet obalia výnimkou → WARNING, aby
-- chyba objednávky nikdy nezablokovala vystavenie, storno ani zmazanie faktúry
-- (pozri faktero-db-zmena-dymova-skuska). Aplikácia volá RPC
-- prepocitaj_vybavenie_objednavky ešte raz a chybu ukáže.
--
-- Overenie po aplikovaní (všetko vo vrátenej transakcii):
--   select pg_get_constraintdef(oid) from pg_constraint
--    where conname = 'stock_reservations_source_document_type_check';  -- obsahuje 'sales_order'
--   npm run db:dym
--   + scenár v do-bloku (objednávka 10 ks → potvrdiť → rezervácia 10; faktúra 4 ks
--     → rezervácia 6, stav partially_invoiced; zálohová 10 ks → bez zmeny;
--     zmazanie faktúry → rezervácia 10, stav confirmed; zrušenie → cancelled) — raise exception na konci.

-- 1. Druh zdrojového dokladu rezervácie
alter table public.stock_reservations
  drop constraint if exists stock_reservations_source_document_type_check;
alter table public.stock_reservations
  add constraint stock_reservations_source_document_type_check
  check (source_document_type in ('quote', 'order', 'invoice_deferred', 'manual', 'sales_order'));

-- 2. Väzba riadku faktúry na položku objednávky
alter table public.invoice_items
  add column if not exists sales_order_item_id uuid
  references public.sales_order_items(id) on delete set null;
create index if not exists ix_invoice_items_sales_order_item
  on public.invoice_items(sales_order_item_id) where sales_order_item_id is not null;

-- 3. Rezervácie podľa objednávky
create or replace function public.synchronizuj_rezervacie_objednavky(_so uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _o record;
  _wh uuid;
  _r record;
  _karty uuid[] := '{}';
begin
  select id, company_id, status::text as stav, deleted_at, reserve_stock, order_number
    into _o from public.sales_orders where id = _so;
  if not found then return; end if;

  if _o.deleted_at is not null or _o.stav in ('draft', 'cancelled') or not coalesce(_o.reserve_stock, false) then
    update public.stock_reservations
       set status = 'cancelled'
     where source_document_type = 'sales_order' and source_document_id = _so and status = 'active';
    return;
  end if;

  _wh := public.default_warehouse_id(_o.company_id);

  for _r in
    with pol as (
      select coalesce(
               s.stock_item_id,
               (select si.id from public.stock_items si
                 where si.company_id = _o.company_id and si.product_id = s.product_id
                   and s.product_id is not null and si.archived_at is null
                 order by si.created_at, si.id limit 1)
             ) as karta,
             greatest(s.quantity - coalesce(s.invoiced_quantity, 0), 0) as zostava
        from public.sales_order_items s
       where s.sales_order_id = _so
    )
    -- Na 3 miesta ako stock_reservations.quantity (numeric(12,3), check > 0):
    -- zostatok 0.0004 je splnená objednávka, nie rezervácia 0.000.
    select p.karta, round(sum(p.zostava), 3) as zostava
      from pol p
      join public.stock_items si on si.id = p.karta and si.company_id = _o.company_id and si.track_stock
     group by p.karta
  loop
    _karty := _karty || _r.karta;
    if _r.zostava <= 0 then
      -- Všetko vyfakturované — tovar odíde faktúrou, rezervácia je splnená.
      update public.stock_reservations
         set status = 'fulfilled'
       where source_document_type = 'sales_order' and source_document_id = _so
         and stock_item_id = _r.karta and status = 'active';
    elsif _wh is null then
      -- Firma nemá predvolený sklad: niet kde rezervovať. Rezerváciu nemeníme
      -- (nevznikne; existujúca ostane, kým sa sklad nenastaví) — nie je splnená.
      null;
    else
      if exists (select 1 from public.stock_reservations
                  where source_document_type = 'sales_order' and source_document_id = _so
                    and stock_item_id = _r.karta and status = 'active') then
        update public.stock_reservations
           set quantity = _r.zostava
         where source_document_type = 'sales_order' and source_document_id = _so
           and stock_item_id = _r.karta and status = 'active'
           and quantity is distinct from _r.zostava;
      else
        insert into public.stock_reservations
          (company_id, stock_item_id, warehouse_id, quantity, source_document_type,
           source_document_id, status, expires_at, note, created_by)
        values
          (_o.company_id, _r.karta, _wh, _r.zostava, 'sales_order',
           _so, 'active', null, 'Objednávka ' || coalesce(_o.order_number, ''), auth.uid());
      end if;
    end if;
  end loop;

  -- Karta, ktorá už na objednávke nie je (položka odstránená / zmenený produkt).
  update public.stock_reservations
     set status = 'cancelled'
   where source_document_type = 'sales_order' and source_document_id = _so
     and status = 'active' and not (stock_item_id = any(_karty));
end;
$$;

-- 4. Vybavenie a stav objednávky zo skutočných faktúr
create or replace function public.prepocitaj_vybavenie_objednavky(_so uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  _o record;
  _chyba boolean;
  _nieco boolean;
  _pocet integer;
  _novy text;
begin
  select id, company_id, status::text as stav into _o
    from public.sales_orders where id = _so for update;
  if not found then
    raise exception 'Objednávka sa nenašla.' using errcode = 'P0002';
  end if;
  -- Volanie cez RPC (prihlásený používateľ) len pre člena firmy; spúšťače a
  -- servisný kľúč (auth.uid() je NULL) idú bez tejto kontroly.
  if auth.uid() is not null and not public.is_company_member(_o.company_id, auth.uid()) then
    raise exception 'Objednávka sa nenašla.' using errcode = 'P0002';
  end if;

  with fakt as (
    select ii.sales_order_item_id as soi,
           coalesce(ii.product_id::text, '') || '|' || ii.name as kluc,
           ii.quantity as q
      from public.invoice_items ii
      join public.invoices i on i.id = ii.invoice_id
     where i.sales_order_id = _so
       and i.company_id = _o.company_id
       and i.type = 'regular'
       and i.deleted_at is null
       and i.cancelled_at is null
       and i.status in ('issued', 'sent', 'paid', 'overdue')  -- nie koncept, nie storno
  ),
  pol as (
    select s.id, s.position, s.quantity,
           coalesce(s.product_id::text, '') || '|' || s.name as kluc
      from public.sales_order_items s
     where s.sales_order_id = _so
  ),
  priame as (
    select f.soi as id, sum(f.q) as q
      from fakt f join pol p on p.id = f.soi
     group by f.soi
  ),
  volne as (
    -- Záloha: riadok bez väzby na položku sa páruje podľa produktu a názvu.
    select f.kluc, sum(f.q) as q
      from fakt f
     where f.soi is null or not exists (select 1 from pol p where p.id = f.soi)
     group by f.kluc
  ),
  kapacita as (
    select p.id, p.kluc, p.position, p.quantity,
           coalesce(pr.q, 0) as priame,
           greatest(p.quantity - coalesce(pr.q, 0), 0) as miesto
      from pol p left join priame pr on pr.id = p.id
  ),
  rozdelene as (
    select k.id, k.quantity, k.priame,
           least(
             k.miesto,
             greatest(
               coalesce(v.q, 0) - coalesce(sum(k.miesto) over (
                 partition by k.kluc order by k.position, k.id
                 rows between unbounded preceding and 1 preceding), 0),
               0)
           ) as z_volnych
      from kapacita k left join volne v on v.kluc = k.kluc
  ),
  nove as (
    select id, round(least(quantity, greatest(priame + z_volnych, 0)), 4) as vybavene
      from rozdelene
  )
  update public.sales_order_items s
     set invoiced_quantity = n.vybavene
    from nove n
   where n.id = s.id and s.invoiced_quantity is distinct from n.vybavene;

  -- Stav ako stavPodlaVybavenia (objednavky-odberatel.ts): koncept a zrušenú faktúra nepreklopí.
  select coalesce(bool_or(quantity - coalesce(invoiced_quantity, 0) > 0), false),
         coalesce(sum(coalesce(invoiced_quantity, 0)), 0) > 0,
         count(*)
    into _chyba, _nieco, _pocet
    from public.sales_order_items where sales_order_id = _so;

  _novy := _o.stav;
  if _o.stav not in ('draft', 'cancelled') and _pocet > 0 then
    _novy := case when not _chyba then 'completed'
                  when _nieco then 'partially_invoiced'
                  else 'confirmed' end;
  end if;

  if _novy is distinct from _o.stav then
    -- Spúšťač sales_orders_rezervacie zosúladí rezervácie.
    update public.sales_orders set status = _novy::public.sales_order_status where id = _so;
  else
    perform public.synchronizuj_rezervacie_objednavky(_so);
  end if;
  return _novy;
end;
$$;

-- 5. Spúšťač na objednávke: zmena stavu, rezervovania alebo zmazanie → rezervácie.
--    Chyba sa NEPREHLTNE — potvrdenie bez rezervácie má zlyhať nahlas.
create or replace function public.trg_sales_orders_rezervacie()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status
     or new.reserve_stock is distinct from old.reserve_stock
     or new.deleted_at is distinct from old.deleted_at then
    perform public.synchronizuj_rezervacie_objednavky(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists sales_orders_rezervacie on public.sales_orders;
create trigger sales_orders_rezervacie
  after update of status, reserve_stock, deleted_at on public.sales_orders
  for each row execute function public.trg_sales_orders_rezervacie();

-- 6. Spúšťač na faktúre (len tabuľka invoices — NEW/OLD stĺpce sú bezpečné).
create or replace function public.trg_invoices_vybavenie_objednavky()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _stara uuid;
  _nova uuid;
  _id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then _stara := old.sales_order_id; _id := old.id; end if;
  if tg_op in ('UPDATE', 'INSERT') then _nova := new.sales_order_id; _id := new.id; end if;
  if _stara is null and _nova is null then return null; end if;
  begin
    if _stara is not null then
      perform public.prepocitaj_vybavenie_objednavky(_stara);
    end if;
    if _nova is not null and _nova is distinct from _stara then
      perform public.prepocitaj_vybavenie_objednavky(_nova);
    end if;
  exception when others then
    raise warning 'Vybavenie objednávky sa neprepočítalo (faktúra %): %', _id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists invoices_vybavenie_objednavky on public.invoices;
create trigger invoices_vybavenie_objednavky
  after insert or delete or update of status, type, deleted_at, cancelled_at, sales_order_id
  on public.invoices
  for each row execute function public.trg_invoices_vybavenie_objednavky();

-- 7. Spúšťač na riadkoch faktúry (len tabuľka invoice_items).
create or replace function public.trg_invoice_items_vybavenie_objednavky()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _stara uuid;
  _nova uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select sales_order_id into _stara from public.invoices where id = old.invoice_id;
  end if;
  if tg_op in ('UPDATE', 'INSERT') then
    select sales_order_id into _nova from public.invoices where id = new.invoice_id;
  end if;
  if _stara is null and _nova is null then return null; end if;
  begin
    if _stara is not null then
      perform public.prepocitaj_vybavenie_objednavky(_stara);
    end if;
    if _nova is not null and _nova is distinct from _stara then
      perform public.prepocitaj_vybavenie_objednavky(_nova);
    end if;
  exception when others then
    raise warning 'Vybavenie objednávky sa neprepočítalo (riadok faktúry): %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists invoice_items_vybavenie_objednavky on public.invoice_items;
create trigger invoice_items_vybavenie_objednavky
  after insert or delete or update of quantity, name, product_id, sales_order_item_id, invoice_id
  on public.invoice_items
  for each row execute function public.trg_invoice_items_vybavenie_objednavky();

-- 8. Práva (PUBLIC drží EXECUTE — faktero-supabase-public-grant)
revoke all on function public.synchronizuj_rezervacie_objednavky(uuid) from public, anon, authenticated;
revoke all on function public.prepocitaj_vybavenie_objednavky(uuid) from public, anon;
grant execute on function public.prepocitaj_vybavenie_objednavky(uuid) to authenticated, service_role;
revoke all on function public.trg_sales_orders_rezervacie() from public, anon, authenticated;
revoke all on function public.trg_invoices_vybavenie_objednavky() from public, anon, authenticated;
revoke all on function public.trg_invoice_items_vybavenie_objednavky() from public, anon, authenticated;

-- 9. Existujúce objednávky (v ostrej DB 0, v testovacích 1) — prepočet podľa nových pravidiel.
do $$
declare _r record;
begin
  for _r in select id from public.sales_orders where deleted_at is null loop
    perform public.prepocitaj_vybavenie_objednavky(_r.id);
  end loop;
end $$;
