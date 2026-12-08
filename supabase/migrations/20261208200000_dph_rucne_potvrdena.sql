-- DPH ručne potvrdená (Patrik 8. 12. 2026).
--
-- GoDaddy (Eterno): „Net 21,99, VAT (23 %) 5,10“ — dodávateľ vyrátal DPH
-- inak (aj z poplatku), 21,99 × 23 % = 5,06. Účtovníčka nevedela zadať DPH
-- podľa dokladu. Odteraz sa DPH riadku dá prepísať aj mimo zaokrúhlenia, keď
-- to človek vedome potvrdí; sadzba ostáva len zo zákonných (to sa nemení).
--
-- Horná hranica odchýlky na riadok: väčšie z 1,00 a 2 % vypočítanej DPH
-- (src/lib/faktero/dph-pravidlo.ts → hornaHranicaOdchylky). Nad ňou chyba
-- ako doteraz. Bez príznaku ostáva tolerancia spúšťača 0,10 na riadok.
--
-- Príznak na doklade:
--   dph_rucne_potvrdene_at  kedy (spúšťač dá now())
--   dph_rucne_potvrdil      kto (spúšťač dá auth.uid(); server so service
--                           role pošle id človeka sám)
--   dph_rucna_odchylka      súčet (DPH − základ × sadzba) riadkov mimo 0,02
--
-- Pravidlá spúšťača:
--   - príznak nastavený v tomto zápise (INSERT alebo zmena _at) → doplní
--     kto/kedy/odchýlku; keď žiadny riadok nie je mimo 0,02, príznak zruší,
--   - zápis, ktorý mení rozpis alebo sumy a príznak neposiela, ho zruší —
--     potvrdenie platí len pre hodnoty, ktoré človek videl,
--   - odchýlka nad 0,10 prejde len s príznakom a do hornej hranice.
--
-- Bez FK na auth.users — odkaz by blokoval zmazanie účtu (pamäť
-- faktero-zrusenie-uctu). Idempotentná.

alter table public.purchase_invoices
  add column if not exists dph_rucne_potvrdene_at timestamptz,
  add column if not exists dph_rucne_potvrdil uuid,
  add column if not exists dph_rucna_odchylka numeric(14, 2);
alter table public.expense_documents
  add column if not exists dph_rucne_potvrdene_at timestamptz,
  add column if not exists dph_rucne_potvrdil uuid,
  add column if not exists dph_rucna_odchylka numeric(14, 2);

comment on column public.purchase_invoices.dph_rucne_potvrdene_at is
  'DPH ručne potvrdená: DPH riadku sa od základ × sadzba líši viac než o zaokrúhlenie (najviac max(1; 2 % DPH)), človek potvrdil, že je tak na doklade dodávateľa.';
comment on column public.expense_documents.dph_rucne_potvrdene_at is
  'DPH ručne potvrdená: DPH riadku sa od základ × sadzba líši viac než o zaokrúhlenie (najviac max(1; 2 % DPH)), človek potvrdil, že je tak na doklade dodávateľa.';
comment on column public.purchase_invoices.dph_rucna_odchylka is
  'Súčet (DPH − základ × sadzba) riadkov rozpisu mimo zaokrúhlenia v čase potvrdenia.';
comment on column public.expense_documents.dph_rucna_odchylka is
  'Súčet (DPH − základ × sadzba) riadkov rozpisu mimo zaokrúhlenia v čase potvrdenia.';

-- Horná hranica ručnej odchýlky DPH riadku (ako hornaHranicaOdchylky v aplikácii).
create or replace function public.faktero_hranica_rucnej_dph(_vypocet numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select greatest(1::numeric, round(abs(coalesce(_vypocet, 0)) * 0.02, 2))
$$;

-- Súčet ručných odchýlok rozpisu (riadky s daňou, |DPH − základ × sadzba| > 0,02).
create or replace function public.faktero_rucna_odchylka_dph(_rozpis jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum(o.rozdiel), 0)
    from (
      select public.faktero_jsonb_cislo(coalesce(r->'dph', r->'vat'))
             - round(public.faktero_jsonb_cislo(coalesce(r->'zaklad', r->'base'))
                     * public.faktero_jsonb_cislo(coalesce(r->'sadzba', r->'rate')) / 100, 2) as rozdiel
        from jsonb_array_elements(case when jsonb_typeof(_rozpis) = 'array' then _rozpis else '[]'::jsonb end) r
       where not (coalesce(r->>'pdp', '') = 'true'
                  or coalesce(r->>'vat_category', '') in ('reverse_charge', 'exempt', 'out_of_scope'))
    ) o
   where abs(o.rozdiel) > 0.02
$$;

-- Má rozpis riadok s daňou mimo zaokrúhlenia 0,02?
create or replace function public.faktero_ma_odchylku_dph(_rozpis jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
      from jsonb_array_elements(case when jsonb_typeof(_rozpis) = 'array' then _rozpis else '[]'::jsonb end) r
     where not (coalesce(r->>'pdp', '') = 'true'
                or coalesce(r->>'vat_category', '') in ('reverse_charge', 'exempt', 'out_of_scope'))
       and abs(public.faktero_jsonb_cislo(coalesce(r->'dph', r->'vat'))
               - round(public.faktero_jsonb_cislo(coalesce(r->'zaklad', r->'base'))
                       * public.faktero_jsonb_cislo(coalesce(r->'sadzba', r->'rate')) / 100, 2)) > 0.02
  )
$$;

-- Kontrola s ručne potvrdenou DPH. Telo ako 6-argumentová verzia
-- (20261113081945), mení sa len posúdenie DPH riadku.
create or replace function public.faktero_chyba_dph(
  _rozpis jsonb,
  _zaklad numeric,
  _dph numeric,
  _krajina text,
  _den date,
  _krajina_dodavatela text,
  _rucne boolean
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  _povolene numeric[] := public.faktero_zakonne_sadzby(_krajina, _den);
  _historicke numeric[] := public.faktero_zakonne_sadzby(_krajina, null);
  _cudzi boolean := nullif(upper(btrim(coalesce(_krajina_dodavatela, ''))), '') is not null
                    and upper(btrim(_krajina_dodavatela)) <> _krajina;
  _r jsonb;
  _i int := 0;
  _n int;
  _sadzba numeric;
  _z numeric;
  _d numeric;
  _vyp numeric;
  _kat text;
  _bez_dane boolean;
  _sum_z numeric := 0;
  _sum_d numeric := 0;
  _pomer numeric;
  _ok boolean;
  _pred text;
  _zoznam text := array_to_string(_povolene, ', ');
begin
  _zaklad := coalesce(_zaklad, 0);
  _dph := coalesce(_dph, 0);

  if jsonb_typeof(_rozpis) is distinct from 'array' or jsonb_array_length(_rozpis) = 0 then
    if abs(_dph) < 0.005 then
      return null;
    end if;
    if abs(_zaklad) < 0.005 then
      return format('doklad má DPH %s bez základu dane — doplňte rozpis DPH po sadzbách.', public.faktero_fmt_sumy(_dph));
    end if;
    if _cudzi then
      return null;
    end if;
    _pomer := _dph / _zaklad * 100;
    select exists (
      select 1 from unnest(_povolene) s
       where s > 0 and (abs(_pomer - s) <= 0.3 or abs(round(_zaklad * s / 100, 2) - _dph) <= 0.02)
    ) into _ok;
    if not _ok then
      return format(
        'DPH %s zo základu %s je %s %%, a to nie je zákonná sadzba (%s %%). Doplňte rozpis DPH po sadzbách.',
        public.faktero_fmt_sumy(_dph), public.faktero_fmt_sumy(_zaklad), replace(trim_scale(round(_pomer, 2))::text, '.', ','), _zoznam);
    end if;
    return null;
  end if;

  _n := jsonb_array_length(_rozpis);
  for _r in select * from jsonb_array_elements(_rozpis) loop
    _i := _i + 1;
    _pred := case when _n > 1 then format('Riadok %s: ', _i) else '' end;
    _sadzba := public.faktero_jsonb_cislo(coalesce(_r->'sadzba', _r->'rate'));
    _z := public.faktero_jsonb_cislo(coalesce(_r->'zaklad', _r->'base'));
    _d := public.faktero_jsonb_cislo(coalesce(_r->'dph', _r->'vat'));
    _kat := coalesce(_r->>'vat_category', '');
    _bez_dane := coalesce(_r->>'pdp', '') = 'true'
                 or _kat in ('reverse_charge', 'exempt', 'out_of_scope');
    _sum_z := _sum_z + _z;
    _sum_d := _sum_d + _d;

    if not _cudzi and not (
      _sadzba = any (case when _z < 0 or _d < 0 then _historicke else _povolene end)
    ) then
      return format('%ssadzba %s %% nie je zákonná sadzba DPH (platia %s %%).',
        _pred, replace(trim_scale(_sadzba)::text, '.', ','), _zoznam);
    end if;

    if _bez_dane then
      if abs(_d) >= 0.005 then
        return format('%splnenie v prenesení, oslobodené alebo mimo predmetu DPH nemôže mať DPH (%s).', _pred, public.faktero_fmt_sumy(_d));
      end if;
    else
      _vyp := round(_z * _sadzba / 100, 2);
      if abs(_vyp - _d) > 0.10 then
        if not coalesce(_rucne, false) then
          return format('%spri %s %% zo základu %s vychádza DPH %s, uložená je %s.',
            _pred, replace(trim_scale(_sadzba)::text, '.', ','), public.faktero_fmt_sumy(_z),
            public.faktero_fmt_sumy(_vyp), public.faktero_fmt_sumy(_d));
        elsif abs(_vyp - _d) > public.faktero_hranica_rucnej_dph(_vyp) then
          return format('%spri %s %% zo základu %s vychádza DPH %s, uložená je %s — ručne sa dá DPH upraviť najviac o %s.',
            _pred, replace(trim_scale(_sadzba)::text, '.', ','), public.faktero_fmt_sumy(_z),
            public.faktero_fmt_sumy(_vyp), public.faktero_fmt_sumy(_d),
            public.faktero_fmt_sumy(public.faktero_hranica_rucnej_dph(_vyp)));
        end if;
      end if;
    end if;
  end loop;

  if abs(_sum_z - _zaklad) > 0.02 then
    return format('súčet základov v rozpise %s nesedí so sumou bez DPH %s.', public.faktero_fmt_sumy(_sum_z), public.faktero_fmt_sumy(_zaklad));
  end if;
  if abs(_sum_d - _dph) > 0.02 then
    return format('súčet DPH v rozpise %s nesedí s DPH dokladu %s.', public.faktero_fmt_sumy(_sum_d), public.faktero_fmt_sumy(_dph));
  end if;
  return null;
end
$$;

-- Pôvodná 6-argumentová verzia (volá sa aj v SELECT na hľadanie zlých dokladov) = bez príznaku.
create or replace function public.faktero_chyba_dph(
  _rozpis jsonb,
  _zaklad numeric,
  _dph numeric,
  _krajina text,
  _den date,
  _krajina_dodavatela text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select public.faktero_chyba_dph(_rozpis, _zaklad, _dph, _krajina, _den, _krajina_dodavatela, false)
$$;

create or replace function public.faktero_dph_zakonne_sadzby()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _krajina text;
  _chyba text;
  _nove_potvrdenie boolean;
  _zmena_sum boolean := false;
begin
  /*
    Príznak ručne potvrdenej DPH — pred všetkými výnimkami, aby kto/kedy
    vždy doplnila databáza a zmena rozpisu bez nového potvrdenia ho zrušila.
  */
  _nove_potvrdenie := new.dph_rucne_potvrdene_at is not null
    and (tg_op = 'INSERT' or new.dph_rucne_potvrdene_at is distinct from old.dph_rucne_potvrdene_at);
  if tg_op = 'UPDATE' then
    if tg_table_name = 'purchase_invoices' then
      _zmena_sum := new.amount_without_vat is distinct from old.amount_without_vat
        or new.vat_amount is distinct from old.vat_amount
        or new.vat_breakdown is distinct from old.vat_breakdown;
    else
      _zmena_sum := new.net_amount is distinct from old.net_amount
        or new.vat_amount is distinct from old.vat_amount
        or new.vat_breakdown is distinct from old.vat_breakdown;
    end if;
  end if;
  if new.dph_rucne_potvrdene_at is not null and not _nove_potvrdenie and _zmena_sum then
    new.dph_rucne_potvrdene_at := null;
  end if;
  if new.dph_rucne_potvrdene_at is not null and not public.faktero_ma_odchylku_dph(new.vat_breakdown) then
    new.dph_rucne_potvrdene_at := null;
  end if;
  if new.dph_rucne_potvrdene_at is null then
    new.dph_rucne_potvrdil := null;
    new.dph_rucna_odchylka := null;
  elsif _nove_potvrdenie then
    new.dph_rucne_potvrdene_at := now();
    new.dph_rucne_potvrdil := coalesce(auth.uid(), new.dph_rucne_potvrdil);
    new.dph_rucna_odchylka := public.faktero_rucna_odchylka_dph(new.vat_breakdown);
  end if;

  -- Prenos z Doklada na kontrole: nekontroluje sa, kým príznak trvá.
  if nullif(btrim(coalesce(new.doklado_id, '')), '') is not null and new.na_kontrolu_at is not null then
    return new;
  end if;
  if tg_table_name = 'purchase_invoices' then
    if coalesce(new.type, '') = 'proforma' or coalesce(new.status, '') = 'draft'
       or coalesce(new.samofakturacia, false) then
      return new;
    end if;
    if not coalesce(new.reverse_charge, false) and coalesce(new.dph_rezim, '') <> 'samozdanenie'
       and public.faktero_firma_neplatitel(new.company_id) then
      return new;
    end if;
    if tg_op = 'UPDATE'
       and coalesce(old.type, '') <> 'proforma' and coalesce(old.status, '') <> 'draft'
       and not (nullif(btrim(coalesce(old.doklado_id, '')), '') is not null and old.na_kontrolu_at is not null)
       and new.amount_without_vat is not distinct from old.amount_without_vat
       and new.vat_amount is not distinct from old.vat_amount
       and new.amount_total is not distinct from old.amount_total
       and new.vat_breakdown is not distinct from old.vat_breakdown
       and new.delivery_date is not distinct from old.delivery_date
       and new.issue_date is not distinct from old.issue_date
       and new.currency is not distinct from old.currency
       and new.supplier_country is not distinct from old.supplier_country
       and new.supplier_ic_dph is not distinct from old.supplier_ic_dph then
      return new;
    end if;
    select public.faktero_krajina_dane(c.country) into _krajina
      from public.companies c where c.id = new.company_id;
    _chyba := public.faktero_chyba_dph(
      new.vat_breakdown, new.amount_without_vat, new.vat_amount,
      coalesce(_krajina, 'SK'), coalesce(new.delivery_date, new.issue_date),
      public.faktero_krajina_dodavatela(new.supplier_country, new.supplier_ic_dph),
      new.dph_rucne_potvrdene_at is not null);
    if _chyba is not null then
      raise exception using
        errcode = 'P0001',
        message = 'FAKTERO_DPH: Faktúru ' || coalesce(nullif(new.invoice_number, ''), 'bez čísla')
                  || ' nemožno uložiť — ' || _chyba;
    end if;
  else
    if public.faktero_firma_neplatitel(new.company_id) then
      return new;
    end if;
    if tg_op = 'UPDATE'
       and not (nullif(btrim(coalesce(old.doklado_id, '')), '') is not null and old.na_kontrolu_at is not null)
       and new.net_amount is not distinct from old.net_amount
       and new.vat_amount is not distinct from old.vat_amount
       and new.total_amount is not distinct from old.total_amount
       and new.vat_breakdown is not distinct from old.vat_breakdown
       and new.issue_date is not distinct from old.issue_date
       and new.supplier_country is not distinct from old.supplier_country
       and new.supplier_ic_dph is not distinct from old.supplier_ic_dph then
      return new;
    end if;
    select public.faktero_krajina_dane(c.country) into _krajina
      from public.companies c where c.id = new.company_id;
    _chyba := public.faktero_chyba_dph(
      new.vat_breakdown, new.net_amount, new.vat_amount,
      coalesce(_krajina, 'SK'), new.issue_date,
      public.faktero_krajina_dodavatela(new.supplier_country, new.supplier_ic_dph),
      new.dph_rucne_potvrdene_at is not null);
    if _chyba is not null then
      raise exception using
        errcode = 'P0001',
        message = 'FAKTERO_DPH: Bloček ' || coalesce(nullif(new.document_number, ''), 'bez čísla')
                  || ' nemožno uložiť — ' || _chyba;
    end if;
  end if;
  return new;
end
$$;

revoke all on function public.faktero_dph_zakonne_sadzby() from public, anon, authenticated;
revoke all on function public.faktero_chyba_dph(jsonb, numeric, numeric, text, date, text, boolean) from public, anon;
grant execute on function public.faktero_chyba_dph(jsonb, numeric, numeric, text, date, text, boolean) to authenticated, service_role;
revoke all on function public.faktero_chyba_dph(jsonb, numeric, numeric, text, date, text) from public, anon;
grant execute on function public.faktero_chyba_dph(jsonb, numeric, numeric, text, date, text) to authenticated, service_role;
revoke all on function public.faktero_hranica_rucnej_dph(numeric) from public, anon;
grant execute on function public.faktero_hranica_rucnej_dph(numeric) to authenticated, service_role;
revoke all on function public.faktero_rucna_odchylka_dph(jsonb) from public, anon;
grant execute on function public.faktero_rucna_odchylka_dph(jsonb) to authenticated, service_role;
revoke all on function public.faktero_ma_odchylku_dph(jsonb) from public, anon;
grant execute on function public.faktero_ma_odchylku_dph(jsonb) to authenticated, service_role;

-- Spúšťač beží aj pri zmene samotného príznaku (doplní kto/kedy/odchýlku).
drop trigger if exists zzz_faktero_dph_zakonne_sadzby on public.purchase_invoices;
create trigger zzz_faktero_dph_zakonne_sadzby
  before insert or update of amount_without_vat, vat_amount, amount_total, vat_breakdown,
    delivery_date, issue_date, currency, supplier_country, supplier_ic_dph, type, status,
    doklado_id, na_kontrolu_at, dph_rucne_potvrdene_at, dph_rucne_potvrdil, dph_rucna_odchylka
  on public.purchase_invoices
  for each row execute function public.faktero_dph_zakonne_sadzby();

drop trigger if exists zzz_faktero_dph_zakonne_sadzby on public.expense_documents;
create trigger zzz_faktero_dph_zakonne_sadzby
  before insert or update of net_amount, vat_amount, total_amount, vat_breakdown, issue_date, supplier_country,
    supplier_ic_dph, doklado_id, na_kontrolu_at, dph_rucne_potvrdene_at, dph_rucne_potvrdil, dph_rucna_odchylka
  on public.expense_documents
  for each row execute function public.faktero_dph_zakonne_sadzby();

-- História dokladu: potvrdenie ručnej DPH (zoznam stĺpcov ako v produkcii k 8. 12. + 2 nové).
drop trigger if exists purchase_invoices_historia on public.purchase_invoices;
create trigger purchase_invoices_historia
  after insert or update on public.purchase_invoices
  for each row execute function public.zapis_historiu_dokladu(
    'type', 'invoice_number', 'supplier_name', 'supplier_ico', 'supplier_ic_dph', 'supplier_iban',
    'issue_date', 'delivery_date', 'due_date', 'received_date', 'amount_without_vat', 'vat_amount',
    'amount_total', 'currency', 'variable_symbol', 'payment_method', 'items', 'status',
    'pohoda_predkontacia', 'pohoda_clenenie_dph', 'kv_clenenie', 'rozuctovanie', 'stredisko', 'cinnost',
    'job_id', 'category', 'note', 'zauctovane_at', 'zauctovanie_zdroj', 'exported_at', 'locked_at',
    'deleted_at', 'stitky', 'odberatel_nesedi', 'dph_rucne_potvrdene_at', 'dph_rucna_odchylka');

drop trigger if exists expense_documents_historia on public.expense_documents;
create trigger expense_documents_historia
  after insert or update on public.expense_documents
  for each row execute function public.zapis_historiu_dokladu(
    'supplier_name', 'supplier_ico', 'supplier_ic_dph', 'document_number', 'issue_date', 'total_amount',
    'vat_amount', 'net_amount', 'currency', 'payment_method', 'items', 'status', 'pohoda_predkontacia',
    'pohoda_clenenie_dph', 'kv_clenenie', 'rozuctovanie', 'stredisko', 'cinnost', 'job_id', 'category',
    'note', 'zauctovane_at', 'zauctovanie_zdroj', 'exported_at', 'locked_at', 'stitky',
    'dph_rucne_potvrdene_at', 'dph_rucna_odchylka');

notify pgrst, 'reload schema';
