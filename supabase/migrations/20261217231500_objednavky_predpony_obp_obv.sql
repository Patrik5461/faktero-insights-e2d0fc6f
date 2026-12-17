-- NEAPLIKOVANÉ — aplikuje hlavný agent (po súhlase Patrika) spolu s kódom
-- (Patrik 17. 12. 2026: predpony ako v Pohode — OP prijaté, OV vydané.)
-- (ciselne-rady.ts PREDPONA, ciselne-rady.db.test.ts).
--
-- Predvolené predpony nových číselných radov objednávok (17. 12. 2026):
--   prijaté objednávky od odberateľov  OBJ → OP  (OP{YYYY}{NNNN})
--   objednávky dodávateľom (vydané)    OBJ → OV  (OV{YYYY}{NNNN})
-- Obe agendy mali „OBJ“ a teda totožné čísla (OBJ20260001 prijatá aj vydaná)
-- — v e-maile, v PDF aj v Pohode (Prijaté vs. Vydané objednávky) sa nedali
-- rozoznať. Skratky podľa smeru ako v Pohode (P = prijatá, V = vydaná).
--
-- Mení sa LEN šablóna pre rad, ktorý sa ešte len založí
-- (`faktero_rad_pre_druh` → `faktero_predvolena_sablona`). Existujúce rady
-- firiem (k 17. 12. 2026: 7× sales_order, 6× purchase_order, všetky
-- OBJ{YYYY}{NNNN}) ani čísla existujúcich objednávok sa NEMENIA — firma,
-- ktorá rad už má, číslue ďalej OBJ…; zmeniť si ho môže v Nastavenia →
-- Číselné rady.

create or replace function public.faktero_predvolena_sablona(_company_id uuid, _kind text)
 returns text
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  _zaklad text;
begin
  select coalesce(nullif(btrim(invoice_number_format), ''), '{YYYY}{NNNN}')
    into _zaklad
    from public.companies
   where id = _company_id;
  _zaklad := coalesce(_zaklad, '{YYYY}{NNNN}');

  return case _kind
           when 'invoice' then _zaklad
           when 'credit_note' then 'D' || _zaklad
           when 'debit_note' then _zaklad
           when 'proforma' then 'ZF' || _zaklad
           when 'advance_payment' then 'DDP' || _zaklad
           when 'quote' then 'Q{YYYY}{NNNN}'
           when 'sales_order' then 'OP{YYYY}{NNNN}'
           when 'purchase_order' then 'OV{YYYY}{NNNN}'
           when 'cash' then 'PD{YYYY}{NNNN}'
           when 'self_billing' then 'SF{YYYY}{NNNN}'
           when 'financing' then 'SPL{YYYY}{NNNN}'
           else _zaklad
         end;
end;
$function$;

-- Práva ostávajú ako doteraz — len zvnútra (20261002103639): create or replace
-- ich nemení; pre istotu znova, BEZ authenticated.
revoke all on function public.faktero_predvolena_sablona(uuid, text) from public, anon, authenticated;
grant execute on function public.faktero_predvolena_sablona(uuid, text) to service_role;
