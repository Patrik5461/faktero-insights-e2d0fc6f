-- Oprava faktúry — nech sa nič nemení samo (Patrik 31. 12. 2026, FAK-787).
--
-- Web „Opraviť faktúru“ už pri zmene dátumu vystavenia neposúva splatnosť sám;
-- ponúkne posun o rovnakú lehotu. Taký posun nie je predĺženie splatnosti
-- (rovnako ako zmena dátumu pri odoslaní, datum-vystavenia.server.ts), no
-- spúšťač zapamataj_povodnu_splatnost bral každú zmenu splatnosti vystavenej
-- faktúry ako predĺženie (povodna_splatnost, predlzene_at, predlzil).
--
-- 1. zapamataj_povodnu_splatnost: pri nastavenom `faktero.posun_splatnosti`
--    a posune splatnosti presne o toľko dní ako dátum vystavenia sa predĺženie
--    nezapíše; skoršie predĺženie ostane (pôvodná splatnosť sa posunie o tú
--    istú lehotu, predlzene_at/predlzil sa nemenia). Iná zmena splatnosti sa
--    aj s príznakom zapíše ako predĺženie — príznak nič neobíde.
-- 2. uloz_upravu_faktury: príznak `_posun_splatnosti` v hlavičke nastaví
--    `faktero.posun_splatnosti` len na čas zápisu hlavičky. Inak bez zmeny
--    (telo z 20261218150000).
--
-- Zámky ostávajú: guard_locked_period_dokladu (invoices_locked_period) beží
-- pred týmto spúšťačom a zmenu dátumu vystavenia v uzavretom období odmietne;
-- zamok_odovzdanej_faktury zamyká issue_date aj due_date odovzdanej faktúry.
-- Bez príznaku (appka, API, Predĺžiť splatnosť) sa správanie nemení.

create or replace function public.zapamataj_povodnu_splatnost()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if new.due_date is distinct from old.due_date
     and old.due_date is not null
     and coalesce(old.status::text, '') <> 'draft' then
    -- Posun s dátumom vystavenia (lehota rovnaká) = nie predĺženie.
    if coalesce(current_setting('faktero.posun_splatnosti', true), '') = 'on'
       and new.due_date is not null
       and new.issue_date is not null and old.issue_date is not null
       and new.issue_date is distinct from old.issue_date
       and (new.due_date - old.due_date) = (new.issue_date - old.issue_date) then
      if old.povodna_splatnost is not null then
        new.povodna_splatnost := old.povodna_splatnost + (new.issue_date - old.issue_date);
      end if;
      return new;
    end if;
    if old.povodna_splatnost is null then
      new.povodna_splatnost := old.due_date;
    end if;
    new.predlzene_at := now();
    new.predlzil := coalesce(auth.uid(), new.predlzil);
  end if;
  return new;
end $function$;

create or replace function public.uloz_upravu_faktury(
  p_id uuid,
  p_hlavicka jsonb,
  p_polozky jsonb,
  p_povodne_upravena timestamptz default null
) returns timestamptz
language plpgsql
security invoker
set search_path to 'public'
as $function$
declare
  _upravena timestamptz;
  _stlpce text;
  _stlpce_poloziek text;
  _riadok jsonb;
  _zmazana timestamptz;
  _f record;
  _mena text;
  _mena_stara text;
  _cz boolean;
  _zaklad numeric;
  _dan numeric;
  _celkom numeric;
  _krajina text;
  _de boolean;
  _kurz numeric;
  _novy_kurz boolean;
  _den_stary date;
  _den_novy date;
  _hranica date;
  _rk numeric;
  _rd date;
begin
  if jsonb_typeof(coalesce(p_hlavicka, '{}'::jsonb)) <> 'object' then
    raise exception 'Hlavička faktúry nie je objekt.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_polozky, '[]'::jsonb)) <> 'array' then
    raise exception 'Položky faktúry nie sú zoznam.' using errcode = '22023';
  end if;

  -- Zámok riadku: súbežné uloženie počká a potom narazí na zmenený čas úpravy.
  select updated_at, deleted_at into _upravena, _zmazana from invoices where id = p_id for update;
  if not found then
    raise exception 'Faktúra sa nenašla.' using errcode = 'P0002';
  end if;
  -- Zmazaná faktúra (kôš) sa neupravuje — najprv ju treba obnoviť.
  if _zmazana is not null then
    raise exception 'Faktúra je zmazaná, upraviť sa nedá. Ak ju potrebujete, najprv ju obnovte zo zoznamu vymazaných faktúr.'
      using errcode = 'PT410', hint = 'faktura_zmazana';
  end if;
  if p_povodne_upravena is not null and _upravena is distinct from p_povodne_upravena then
    raise exception 'FAKTERO_SUBEH: Faktúru medzitým zmenil niekto iný (iná karta alebo kolega). Načítajte ju znova — vaše zmeny sa neuložili.'
      using errcode = 'PT409', hint = 'faktura_zmenena';
  end if;

  -- Sumy v domácej mene k novým súčtom (pozri hlavičku migrácie).
  p_hlavicka := coalesce(p_hlavicka, '{}'::jsonb);
  if not (p_hlavicka ?| array['exchange_rate', 'exchange_rate_date', 'exchange_rate_source',
                              'subtotal_eur', 'vat_total_eur', 'total_eur']) then
    select i.currency, i.exchange_rate, i.exchange_rate_date, i.exchange_rate_source,
           i.subtotal, i.vat_total, i.total, i.total_eur, i.issue_date, i.delivery_date, c.country
      into _f
      from invoices i
      join companies c on c.id = i.company_id
     where i.id = p_id;
    _mena_stara := upper(trim(coalesce(_f.currency, '')));
    _mena := upper(trim(coalesce(p_hlavicka->>'currency', _f.currency, '')));
    _krajina := upper(trim(coalesce(_f.country, '')));
    _cz := _krajina ~ '^(CZ|CZE|ČESK|CESK|CZECH)';
    _de := _krajina in ('DE', 'DEU') or _krajina ~ '^(DEUTSCHLAND|NEMECK|NĚMECK|GERMANY|BUNDESREPUBLIK)';
    if _mena is distinct from _mena_stara then
      if _f.exchange_rate is not null or _f.total_eur is not null then
        p_hlavicka := p_hlavicka || jsonb_build_object(
          'exchange_rate', null, 'exchange_rate_date', null, 'exchange_rate_source', null,
          'subtotal_eur', null, 'vat_total_eur', null, 'total_eur', null);
      end if;
    elsif _mena <> '' and _mena <> (case when _cz then 'CZK' else 'EUR' end)
          and coalesce(_f.exchange_rate, 0) > 0 then
      _kurz := _f.exchange_rate;
      _novy_kurz := false;
      /*
        Iný deň dodania (bez dátumu dodania deň vystavenia) = iný deň kurzu.
        Kurz sa vezme z pamäte kurzov (exchange_rates = ECB, deň pred dodaním;
        kurzy_cnb = ČNB, deň plnenia), ak tam je najviac 5 dní starý — ako
        kurzPreDoklad. Kurz z importu bez dňa a nemecká firma (BMF/denný ECB)
        ostávajú pri uloženom kurze; web ich doladí cez prepocitajFakturuFn.
      */
      _den_stary := coalesce(_f.delivery_date, _f.issue_date);
      _den_novy := coalesce(
        case when p_hlavicka ? 'delivery_date' then nullif(p_hlavicka->>'delivery_date', '')::date else _f.delivery_date end,
        case when p_hlavicka ? 'issue_date' then nullif(p_hlavicka->>'issue_date', '')::date else _f.issue_date end);
      if _den_novy is not null and _den_novy is distinct from _den_stary
         and _f.exchange_rate_date is not null and not _de
         and coalesce(_f.exchange_rate_source, '') in ('', 'ecb', 'cnb') then
        _hranica := case when _cz then _den_novy else _den_novy - 1 end;
        _rk := null;
        _rd := null;
        if _cz then
          select k.kurz, k.den into _rk, _rd from kurzy_cnb k
           where k.mena = _mena and k.den <= _hranica order by k.den desc limit 1;
        else
          select k.kurz, k.den into _rk, _rd from exchange_rates k
           where k.mena = _mena and k.den <= _hranica order by k.den desc limit 1;
        end if;
        if _rk > 0 and _hranica - _rd <= 5
           and (_rk is distinct from _f.exchange_rate or _rd is distinct from _f.exchange_rate_date) then
          _kurz := _rk;
          _novy_kurz := true;
          p_hlavicka := p_hlavicka || jsonb_build_object(
            'exchange_rate', _rk, 'exchange_rate_date', _rd,
            'exchange_rate_source', case when _cz then 'cnb' else 'ecb' end);
        end if;
      end if;
      _zaklad := coalesce(nullif(p_hlavicka->>'subtotal', '')::numeric, _f.subtotal, 0);
      _dan := coalesce(nullif(p_hlavicka->>'vat_total', '')::numeric, _f.vat_total, 0);
      _celkom := coalesce(nullif(p_hlavicka->>'total', '')::numeric, _f.total, 0);
      if _novy_kurz or (_zaklad, _dan, _celkom) is distinct from (_f.subtotal, _f.vat_total, _f.total) then
        p_hlavicka := p_hlavicka || jsonb_build_object(
          'subtotal_eur', floor(case when _cz then _zaklad * _kurz else _zaklad / _kurz end * 100 + 0.5) / 100,
          'vat_total_eur', floor(case when _cz then _dan * _kurz else _dan / _kurz end * 100 + 0.5) / 100,
          'total_eur', floor(case when _cz then _celkom * _kurz else _celkom / _kurz end * 100 + 0.5) / 100);
      end if;
    end if;
  end if;

  -- Hlavička: len stĺpce, ktoré prišli a v tabuľke naozaj sú (id a firma sa nemenia).
  select string_agg(quote_ident(a.attname), ', ')
    into _stlpce
    from pg_attribute a
   where a.attrelid = 'public.invoices'::regclass
     and a.attnum > 0 and not a.attisdropped
     and a.attname not in ('id', 'company_id', 'created_at', 'updated_at')
     and p_hlavicka ? a.attname;
  -- Príznak `_posun_splatnosti` (nie je stĺpec): splatnosť sa posúva o rovnakú
  -- lehotu ako dátum vystavenia — spúšťač zapamataj_povodnu_splatnost to
  -- nezapíše ako predĺženie. Platí len počas tohto zápisu.
  if coalesce(p_hlavicka->>'_posun_splatnosti', '') = 'true' then
    perform set_config('faktero.posun_splatnosti', 'on', true);
  end if;
  if _stlpce is not null then
    execute format(
      'update public.invoices set (%1$s) = (select %1$s from jsonb_populate_record(null::public.invoices, $2)) where id = $1',
      _stlpce
    ) using p_id, p_hlavicka;
  end if;
  perform set_config('faktero.posun_splatnosti', '', true);

  delete from invoice_items where invoice_id = p_id;

  -- Po riadkoch: stĺpec, ktorý riadok nemá, dostane predvolenú hodnotu tabuľky (nie NULL).
  for _riadok in select value from jsonb_array_elements(coalesce(p_polozky, '[]'::jsonb)) loop
    if jsonb_typeof(_riadok) <> 'object' then
      raise exception 'Položka faktúry nie je objekt.' using errcode = '22023';
    end if;
    select string_agg(quote_ident(a.attname), ', ')
      into _stlpce_poloziek
      from pg_attribute a
     where a.attrelid = 'public.invoice_items'::regclass
       and a.attnum > 0 and not a.attisdropped
       and a.attname not in ('id', 'invoice_id', 'created_at')
       and _riadok ? a.attname;
    if _stlpce_poloziek is null then
      raise exception 'Položka faktúry je prázdna.' using errcode = '22023';
    end if;
    execute format(
      'insert into public.invoice_items (invoice_id, %1$s) select $1, %1$s from jsonb_populate_record(null::public.invoice_items, $2)',
      _stlpce_poloziek
    ) using p_id, _riadok;
  end loop;

  select updated_at into _upravena from invoices where id = p_id;
  return _upravena;
end;
$function$;

revoke all on function public.uloz_upravu_faktury(uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.uloz_upravu_faktury(uuid, jsonb, jsonb, timestamptz) to authenticated, service_role;
