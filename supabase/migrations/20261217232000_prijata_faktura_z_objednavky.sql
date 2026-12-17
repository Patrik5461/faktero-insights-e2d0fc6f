-- NEAPLIKOVANÉ — aplikovať až po nasadení kódu (Patrikov pokyn).
--
-- Prijatá faktúra z objednávky u dodávateľa: väzba v hlavičke.
--
-- Väzba, podľa ktorej Faktero počíta vyfakturované a chráni sklad pred
-- dvojitým naskladnením, je na položkách (`items[].purchase_order_id`,
-- `items[].purchase_order_item_id`) — funguje aj bez tohto stĺpca. Stĺpec
-- je pre prehľad, filtrovanie a referenčnú integritu (zmazaná objednávka
-- väzbu vynuluje, faktúra ostane).
--
-- Kód (`vytvorPrijatuZObjednavky`) stĺpec zapisuje; kým migrácia nie je
-- v databáze, zápis bez neho zopakuje (PGRST204), takže poradie nasadenia
-- nič nerozbije.
--
-- Žiadny spúšťač, žiadna zmena existujúcich riadkov (v ostrej DB je 0
-- objednávok u dodávateľov). Nový stĺpec nie je v zozname stĺpcov zámku
-- odovzdania ani uzamknutia obdobia — export do Pohody sa ho netýka.
--
-- Overenie po aplikovaní:
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'purchase_invoices'
--      and column_name = 'purchase_order_id';
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conname = 'purchase_invoices_purchase_order_id_fkey';
--   npm run db:dym   -- dymová skúška spúšťačov (purchase_invoices INSERT/UPDATE)

alter table public.purchase_invoices
  add column if not exists purchase_order_id uuid
    references public.purchase_orders(id) on delete set null;

create index if not exists purchase_invoices_purchase_order_id_idx
  on public.purchase_invoices (purchase_order_id)
  where purchase_order_id is not null;

comment on column public.purchase_invoices.purchase_order_id is
  'Objednávka u dodávateľa, z ktorej faktúra vznikla. Podrobná väzba je na položkách (items[].purchase_order_item_id).';
