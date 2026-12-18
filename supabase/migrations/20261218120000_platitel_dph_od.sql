-- NEAPLIKOVANÉ (18. 12. 2026) — „Plátca DPH od“ (Patrik + Tony 18. 12. 2026).
--
-- Firma sa môže stať platiteľom DPH so spätnou účinnosťou (napr. CINZIA s.r.o.,
-- CZ) alebo jej registrácia skončí. Doteraz platilo `vat_payer` pre všetky
-- doklady naraz. Rozhodujúci deň dokladu je DUZP (`delivery_date`), inak
-- dátum vystavenia (`issue_date`).
--
--   vat_payer_od  prvý deň platiteľstva (aj spätne); DUZP pred ním = neplatiteľ
--   vat_payer_do  posledný deň platiteľstva (zrušenie registrácie) — platí pre
--                 firmu, ktorá je dnes neplatiteľ (`vat_payer = false`)
--
-- Prázdne obe = presne doterajšie správanie (žiadna zmena pre existujúce firmy).
--
-- Poradie nasadenia: túto migráciu aplikovať PRED nasadením kódu — kód
-- stĺpce číta v selectoch (bez nich by dotazy padli). Stĺpce sú nepovinné a
-- spúšťače pri prázdnych hraniciach robia to isté ako doteraz, takže starý kód
-- s novou DB beží bez zmeny.
--
-- Po aplikácii: `npm run db:dym`.

alter table public.companies
  add column if not exists vat_payer_od date,
  add column if not exists vat_payer_do date;

comment on column public.companies.vat_payer_od is
  'Platiteľ DPH od (vrátane) — doklad s DUZP pred týmto dňom je doklad neplatiteľa. NULL = odjakživa.';
comment on column public.companies.vat_payer_do is
  'Platiteľ DPH do (vrátane) — pri firme, ktorá je dnes neplatiteľ: doklad s DUZP do tohto dňa je doklad platiteľa. NULL = nikdy.';

alter table public.companies drop constraint if exists companies_vat_payer_od_do_check;
alter table public.companies add constraint companies_vat_payer_od_do_check
  check (vat_payer_od is null or vat_payer_do is null or vat_payer_od <= vat_payer_do);

/*
  Bola firma k danému dňu NEplatiteľ? Zrkadlo `platitelKuDnu` z
  `src/lib/faktero/dph-rezim.ts`, ale nad `vat_payer` (ako doterajšie spúšťače):
   - bez hraníc alebo bez dňa: `vat_payer = false` (presne doterajšia podmienka),
   - platiteľ (`vat_payer` true/NULL): neplatiteľ pred `vat_payer_od`,
   - neplatiteľ: platiteľ len v rozpätí [vat_payer_od, vat_payer_do].
  SECURITY INVOKER — číta firmu s právami volajúceho, ako spúšťače doteraz.
*/
create or replace function public.faktero_neplatitel_ku_dnu(_company_id uuid, _den date)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select coalesce((
    select case
      when (c.vat_payer_od is null and c.vat_payer_do is null) or _den is null
        then c.vat_payer = false
      when c.vat_payer is distinct from false
        then c.vat_payer_od is not null and _den < c.vat_payer_od
      else not (
        c.vat_payer_do is not null and _den <= c.vat_payer_do
        and (c.vat_payer_od is null or _den >= c.vat_payer_od)
      )
    end
    from public.companies c
    where c.id = _company_id
  ), false);
$function$;

/*
  Hlavička faktúry. Spúšťač je len na `invoices` (NEW.delivery_date/issue_date
  tu existujú). Zmena DUZP/vystavenia sa kontroluje len pri firme s hranicami —
  inak sa správanie nemení ani pri úprave dátumu starších dokladov.
*/
create or replace function public.invoices_dph_neplatitela()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  upozornenie constant text := 'Import: firma nie je platiteľ DPH, ale doklad zo zdroja nesie DPH. Skontrolujte ho.';
  _hranice boolean;
  _den date;
begin
  if coalesce(new.vat_total, 0) = 0 then
    return new;
  end if;
  select (c.vat_payer_od is not null or c.vat_payer_do is not null) into _hranice
    from public.companies c where c.id = new.company_id;
  _hranice := coalesce(_hranice, false);
  if not (tg_op = 'INSERT'
          or new.vat_total is distinct from old.vat_total
          or new.company_id is distinct from old.company_id
          or (_hranice and (new.delivery_date is distinct from old.delivery_date
                            or new.issue_date is distinct from old.issue_date))) then
    return new;
  end if;
  _den := coalesce(new.delivery_date, new.issue_date);
  if public.faktero_neplatitel_ku_dnu(new.company_id, _den) then
    if current_user not in ('authenticated', 'anon') and nullif(btrim(coalesce(new.import_source, '')), '') is not null then
      if position(upozornenie in coalesce(new.komentar, '')) = 0 then
        new.komentar := case when coalesce(btrim(new.komentar), '') = '' then upozornenie
                             else upozornenie || E'\n' || new.komentar end;
      end if;
      return new;
    end if;
    if _hranice then
      raise exception 'Firma k dátumu dodania % nebola platiteľ DPH (Nastavenia → Firma → Platiteľ DPH od/do) — faktúra nesmie mať DPH. Nastavte sadzbu 0 %%.',
        to_char(_den, 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
    raise exception 'Firma nie je platiteľ DPH — faktúra nesmie mať DPH. Nastavte sadzbu 0 %%.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

drop trigger if exists invoices_dph_neplatitela on public.invoices;
create trigger invoices_dph_neplatitela
  before insert or update of vat_total, company_id, delivery_date, issue_date on public.invoices
  for each row execute function public.invoices_dph_neplatitela();

/* Položky faktúry — deň berie z hlavičky. Spúšťač je len na `invoice_items`. */
create or replace function public.invoice_items_dph_neplatitela()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if (coalesce(new.vat_amount, 0) <> 0 or coalesce(new.vat_rate, 0) <> 0)
     and (tg_op = 'INSERT'
          or new.vat_amount is distinct from old.vat_amount
          or new.vat_rate is distinct from old.vat_rate
          or new.invoice_id is distinct from old.invoice_id)
     and exists (
       select 1 from public.invoices i
       where i.id = new.invoice_id
         and public.faktero_neplatitel_ku_dnu(i.company_id, coalesce(i.delivery_date, i.issue_date))
         and not (current_user not in ('authenticated', 'anon')
                  and nullif(btrim(coalesce(i.import_source, '')), '') is not null)
     ) then
    raise exception 'Firma nie je platiteľ DPH — položka „%“ nesmie mať DPH. Nastavte sadzbu 0 %%.', new.name using errcode = 'P0001';
  end if;
  return new;
end $function$;

/*
  Nemení sa: `faktero_neplatitel_bez_odpoctu` (prijaté faktúry a bločky —
  odpočet neplatiteľa vypína potichu podľa dnešného režimu). Doklady spred
  registrácie sa vo výkazoch DPH neodpočítajú (kód, výtka), ale príznak
  `odpocet` sa v DB nemení — pri registrácii môže vzniknúť nárok na odpočet
  aj z nákupov spred nej (SK § 55a), to rozhodne účtovník.
*/
