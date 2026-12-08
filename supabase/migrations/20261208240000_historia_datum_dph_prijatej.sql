-- História prijatej faktúry sleduje aj `datum_dph` (dátum daňovej povinnosti / odpočtu).
-- Export do Pohody s dátumom zaúčtovania (Timotea 8. 12. 2026) presúva doklad
-- vo Fakteri do obdobia DPH, v ktorom ho dostala Pohoda — zmena musí byť
-- v histórii dokladu. Zoznam stĺpcov = produkcia k 8. 12. (20261208200000) + datum_dph.
drop trigger if exists purchase_invoices_historia on public.purchase_invoices;
create trigger purchase_invoices_historia
  after insert or update on public.purchase_invoices
  for each row execute function public.zapis_historiu_dokladu(
    'type', 'invoice_number', 'supplier_name', 'supplier_ico', 'supplier_ic_dph', 'supplier_iban',
    'issue_date', 'delivery_date', 'datum_dph', 'due_date', 'received_date', 'amount_without_vat', 'vat_amount',
    'amount_total', 'currency', 'variable_symbol', 'payment_method', 'items', 'status',
    'pohoda_predkontacia', 'pohoda_clenenie_dph', 'kv_clenenie', 'rozuctovanie', 'stredisko', 'cinnost',
    'job_id', 'category', 'note', 'zauctovane_at', 'zauctovanie_zdroj', 'exported_at', 'locked_at',
    'deleted_at', 'stitky', 'odberatel_nesedi', 'dph_rucne_potvrdene_at', 'dph_rucna_odchylka');
