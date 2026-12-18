-- NEAPLIKOVANÉ — aplikovať až PO migráciách 20261217230000, 20261217231500,
-- 20261217232000 a po nasadení kódu (kód volá RPC vystav_dodaci_list /
-- stornuj_dodaci_list a číta delivery_notes, sales_order_items.delivered_quantity).
--
-- Dodací list (výdajka) z prijatej objednávky — ako v POHODE (bod 5, Patrik 17. 12. 2026).
--
-- 1. Tabuľky delivery_notes + delivery_note_items. Dodací list je doklad
--    s číslom z vlastného radu „delivery_note“ (predvolene DL{YYYY}{NNNN}).
--    Zapisuje sa LEN cez RPC (security definer) — klient má len SELECT.
--    Stav: issued / cancelled. Mazanie nie je: storno ponechá doklad
--    i číslo a sklad vráti opačným pohybom.
-- 2. sales_order_items.delivered_quantity = koľko z položky odišlo (alebo
--    určite odíde faktúrou) zo skladu. Počíta ho databáza
--    (obnov_vydane_objednavky), nikdy aplikácia. PRAVIDLO (code-review 18. 12.):
--      vydané = D + F_viazané + V_voľné
--      D           = aktívne dodacie listy položky,
--      F_viazané   = nevrátený výdaj (pohyby typu faktura) riadkov faktúr
--                    s väzbou sales_order_item_id na položku,
--      V_voľné     = riadky BEZ väzby (staršie faktúry, ručne pridané riadky)
--                    na ostrých faktúrach objednávky (type regular, stav
--                    issued/sent/paid/overdue, nie kôš, nie storno, nie
--                    deferred_stock_issue), spárované záložne podľa
--                    product_id|name ako vo vybavení (prepocitaj_vybavenie_
--                    objednavky): po položkách v poradí, najviac do
--                    objednané − D − F_viazané. Rátajú sa CELÉ, aj keď faktúra
--                    ešte nie je odoslaná — trg_invoice_stock_sync riadok bez
--                    väzby vydá celý (nič neodpočíta), takže dodací list ho
--                    vydať nesmie.
--    Viazané riadky faktúry vo stave issued (ešte nevydané) dodací list
--    vydať smie: faktúra potom pri odoslaní vydá len rozdiel
--    (faktero_vydat_za_riadok_faktury), nič sa nezdvojí.
--    Dodací list vydá najviac objednané − vydané.
-- 3. Rezervácia = objednané − max(vyfakturované, vydané), zaokrúhlené na
--    3 miesta (numeric(12,3) > 0): ≤ 0 → fulfilled; firma bez skladu →
--    rezervácia sa nemení, nikdy fulfilled
--    (synchronizuj_rezervacie_objednavky nahradená).
-- 4. Faktúra z objednávky NEVYDÁ tovar druhýkrát. trg_invoice_stock_sync pri
--    riadku s sales_order_item_id vydá len
--      clamp( max(D, S) − (D + F_ostatné), 0, množstvo riadku )
--    D = aktívne dodacie listy položky, S = riadky ostrých faktúr v stave
--    sent/paid na položku (vrátane tejto), F_ostatné = výdaj iných riadkov
--    faktúr na položku. Storno faktúry vracia presne to, čo pohyb vydal
--    (množstvo z pohybu, nie z riadku). Riadok bez väzby na objednávku
--    sa správa ako doteraz (vydá celé množstvo).
--    Naopak dodací list vydá najviac objednané − vydané (D + F + V, bod 2),
--    takže tovar vydaný faktúrou sa dodacím listom nevydá.
-- 4c. Kôš a úplné zmazanie faktúry (Patrik 17. 12. 2026 cez hlavného agenta):
--    dnes trg_invoice_stock_sync vracal tovar len pri storne/koncepte
--    (status), pri koši (deleted_at) ani pri úplnom zmazaní NIČ — tovar ostal
--    vydaný. Teraz: kôš → vrátenie, obnovenie z koša (sent/paid) → nový výdaj,
--    úplné zmazanie → BEFORE DELETE vráti, čo ešte nie je vrátené. Vrátenie
--    je opačný pohyb (faktura ↔ dobropis) s rovnakou cenou a unit_cost ako
--    výdaj, na pôvodnom sklade. Idempotentne podľa párov reversed_movement_id.
--    Výdaj z dodacieho listu faktúra nevracia (nie je jej pohyb).
-- 5. Storno dodacieho listu: opačný pohyb typu „oprava“ (+množstvo,
--    reversed_movement_id, unit_cost pôvodného výdaja) — pohyby sa nemažú.
--    Storno je ZAKÁZANÉ, ak by vyfakturovaný tovar ostal nevydaný
--    (faktúra sa naň spoľahla a sama ho nevydala) — najprv storno faktúry.
-- 6. Číselný rad „delivery_note“: kind check, názov, šablóna DL{YYYY}{NNNN},
--    faktero_cislo_obsadene, faktero_next_series_number (celé funkcie
--    skopírované z DB 17. 12. 2026 + vetva delivery_note; šablóna aj s OP/OV
--    z 20261217231500).
-- 7. companies.dodaci_list_s_cenami (predvolene false — dodací list bez cien).
--
-- Ocenenie: výdaj z dodacieho listu je typ „vydaj“, unit_cost doplní
-- stock_movement_cost_snapshot váženou nákupnou cenou (ako ostatné výdaje).
-- Pohoda: pohyby idú výdajkou cez nacitajPohyby/zoskupPohyby (jedna výdajka
-- na dodací list — source_document_id), faktúry idú textovými položkami bez
-- stockItem, takže sa nič nevydá dvakrát.
--
-- Overenie po aplikovaní: npm run db:dym + scenár z popisu commitu v do-bloku.

-- ───────────────────────── 1. Tabuľky ─────────────────────────
alter table public.companies
  add column if not exists dodaci_list_s_cenami boolean not null default false;
comment on column public.companies.dodaci_list_s_cenami is
  'Predvolená voľba pri vystavení dodacieho listu z objednávky: tlačiť ceny (false = bez cien).';

alter table public.sales_order_items
  add column if not exists delivered_quantity numeric not null default 0;
comment on column public.sales_order_items.delivered_quantity is
  'Vydané zo skladu (dodacie listy + výdaj faktúr). Počíta obnov_vydane_objednavky.';

create table if not exists public.delivery_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  sales_order_id uuid not null references public.sales_orders(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text,
  delivery_note_number text not null,
  number_series_id uuid references public.number_series(id) on delete set null,
  issue_date date not null default ((now() at time zone 'Europe/Bratislava')::date),
  warehouse_id uuid references public.warehouses(id) on delete restrict,
  s_cenami boolean not null default false,
  note text,
  status text not null default 'issued' check (status in ('issued', 'cancelled')),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint delivery_notes_cislo_unique unique (company_id, delivery_note_number)
);
create index if not exists delivery_notes_sales_order_idx on public.delivery_notes(sales_order_id);
create index if not exists delivery_notes_company_date_idx on public.delivery_notes(company_id, issue_date desc);

create table if not exists public.delivery_note_items (
  id uuid primary key default gen_random_uuid(),
  delivery_note_id uuid not null references public.delivery_notes(id) on delete cascade,
  sales_order_item_id uuid not null references public.sales_order_items(id) on delete restrict,
  stock_item_id uuid references public.stock_items(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  position integer not null default 0,
  name text not null,
  description text,
  unit text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric not null default 0,
  vat_rate numeric not null default 0
);
create index if not exists delivery_note_items_note_idx on public.delivery_note_items(delivery_note_id);
create index if not exists delivery_note_items_soi_idx on public.delivery_note_items(sales_order_item_id);

alter table public.delivery_notes enable row level security;
alter table public.delivery_note_items enable row level security;

-- Klient len číta; zápis výhradne cez RPC nižšie.
revoke all on public.delivery_notes from public, anon, authenticated;
revoke all on public.delivery_note_items from public, anon, authenticated;
grant select on public.delivery_notes to authenticated;
grant select on public.delivery_note_items to authenticated;
grant all on public.delivery_notes to service_role;
grant all on public.delivery_note_items to service_role;

drop policy if exists "Members read delivery notes" on public.delivery_notes;
create policy "Members read delivery notes" on public.delivery_notes
  for select to authenticated
  using (public.is_company_member(company_id, (select auth.uid())));
drop policy if exists "Members read delivery note items" on public.delivery_note_items;
create policy "Members read delivery note items" on public.delivery_note_items
  for select to authenticated
  using (exists (select 1 from public.delivery_notes d
                  where d.id = delivery_note_items.delivery_note_id
                    and public.is_company_member(d.company_id, (select auth.uid()))));
drop policy if exists "mfa ak je zapnute" on public.delivery_notes;
create policy "mfa ak je zapnute" on public.delivery_notes as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
drop policy if exists "mfa ak je zapnute" on public.delivery_note_items;
create policy "mfa ak je zapnute" on public.delivery_note_items as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
select public.vlastny_pristup_politiky_na('delivery_notes', 'company_id', 'faktury');
select public.vlastny_pristup_politiky_na(
  'delivery_note_items',
  '(select r.company_id from public.delivery_notes r where r.id = delivery_note_items.delivery_note_id)',
  'faktury');

-- ───────────────────────── 6. Číselný rad ─────────────────────────
alter table public.number_series drop constraint if exists number_series_kind_check;
alter table public.number_series add constraint number_series_kind_check
  check (kind = any (array['invoice', 'proforma', 'credit_note', 'debit_note', 'advance_payment',
                           'quote', 'sales_order', 'purchase_order', 'cash', 'self_billing',
                           'financing', 'delivery_note']));

create or replace function public.faktero_nazov_radu(_kind text)
 returns text
 language sql
 immutable
 set search_path to 'public'
as $function$
  select case _kind
           when 'invoice' then 'Faktúry'
           when 'credit_note' then 'Dobropisy'
           when 'debit_note' then 'Ťarchopisy'
           when 'proforma' then 'Zálohové faktúry'
           when 'advance_payment' then 'Doklady k prijatej platbe'
           when 'quote' then 'Cenové ponuky'
           when 'sales_order' then 'Prijaté objednávky'
           when 'purchase_order' then 'Objednávky u dodávateľa'
           when 'cash' then 'Pokladničné doklady'
           when 'self_billing' then 'Samofaktúry'
           when 'financing' then 'Splátky leasingov a úverov'
           when 'delivery_note' then 'Dodacie listy'
           else 'Doklady'
         end;
$function$;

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
           when 'delivery_note' then 'DL{YYYY}{NNNN}'
           else _zaklad
         end;
end;
$function$;
revoke all on function public.faktero_predvolena_sablona(uuid, text) from public, anon, authenticated;
grant execute on function public.faktero_predvolena_sablona(uuid, text) to service_role;

create or replace function public.faktero_cislo_obsadene(_company_id uuid, _kind text, _cislo text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if _kind = 'quote' then
    return exists (select 1 from public.quotes
                    where company_id = _company_id and quote_number = _cislo);
  elsif _kind = 'sales_order' then
    return exists (select 1 from public.sales_orders
                    where company_id = _company_id and order_number = _cislo);
  elsif _kind = 'purchase_order' then
    return exists (select 1 from public.purchase_orders
                    where company_id = _company_id and order_number = _cislo);
  elsif _kind = 'cash' then
    return exists (select 1 from public.cash_entries
                    where company_id = _company_id and entry_number = _cislo);
  elsif _kind = 'self_billing' then
    return exists (select 1 from public.purchase_invoices
                    where company_id = _company_id and samofakturacia
                      and invoice_number = _cislo);
  elsif _kind = 'financing' then
    return exists (select 1 from public.financing_installments
                    where company_id = _company_id and cislo_dokladu = _cislo);
  elsif _kind = 'delivery_note' then
    return exists (select 1 from public.delivery_notes
                    where company_id = _company_id and delivery_note_number = _cislo);
  end if;
  raise exception 'Druh dokladu % nemá vlastný rad.', _kind;
end;
$function$;

create or replace function public.faktero_next_series_number(_company_id uuid, _kind text, _series_id uuid default null::uuid, _date date default null::date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  _uid uuid := auth.uid();
  _den date := coalesce(_date, (now() at time zone 'Europe/Bratislava')::date);
  _rad_id uuid;
  _format text;
  _od_poradia integer;
  _mesacny boolean;
  _od date;
  _do date;
  _strop integer;
  _i integer;
  _n integer;
  _cislo text;
  _volne boolean;
BEGIN IF auth.uid() IS NOT NULL AND NOT public.mfa_ok() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  if _uid is not null and not public.is_company_member(_company_id, _uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  _rad_id := coalesce(_series_id, public.faktero_rad_pre_druh(_company_id, _kind));

  select format, greatest(coalesce(start_from, 1), 1)
    into _format, _od_poradia
    from public.number_series
   where id = _rad_id and company_id = _company_id
   for update;
  if _format is null then raise exception 'Číselný rad sa nenašiel.'; end if;

  _mesacny := _format like '%{MM}%';
  if _mesacny then
    _od := date_trunc('month', _den)::date;
    _do := (_od + interval '1 month')::date;
  else
    _od := date_trunc('year', _den)::date;
    _do := (_od + interval '1 year')::date;
  end if;

  if _kind = 'quote' then
    select _od_poradia + count(*) into _strop from public.quotes
     where company_id = _company_id and issue_date >= _od and issue_date < _do;
  elsif _kind = 'sales_order' then
    select _od_poradia + count(*) into _strop from public.sales_orders
     where company_id = _company_id and order_date >= _od and order_date < _do;
  elsif _kind = 'purchase_order' then
    select _od_poradia + count(*) into _strop from public.purchase_orders
     where company_id = _company_id and order_date >= _od and order_date < _do;
  elsif _kind = 'cash' then
    select _od_poradia + count(*) into _strop from public.cash_entries
     where company_id = _company_id and entry_date >= _od and entry_date < _do;
  elsif _kind = 'self_billing' then
    select _od_poradia + count(*) into _strop from public.purchase_invoices
     where company_id = _company_id and samofakturacia
       and issue_date >= _od and issue_date < _do;
  elsif _kind = 'financing' then
    select _od_poradia + count(*) into _strop from public.financing_installments
     where company_id = _company_id and cislo_dokladu is not null
       and due_date >= _od and due_date < _do;
  elsif _kind = 'delivery_note' then
    select _od_poradia + count(*) into _strop from public.delivery_notes
     where company_id = _company_id and issue_date >= _od and issue_date < _do;
  else
    raise exception 'Druh dokladu % nemá vlastný rad.', _kind;
  end if;

  _n := _od_poradia;
  _volne := false;
  for _i in _od_poradia..greatest(coalesce(_strop, _od_poradia), _od_poradia) loop
    _cislo := public.faktero_cislo_zo_sablony(_format, _den, _i);
    _volne := not public.faktero_cislo_obsadene(_company_id, _kind, _cislo);
    _n := _i;
    exit when _volne;
  end loop;

  if not _volne then
    loop
      _n := _n + 1;
      _cislo := public.faktero_cislo_zo_sablony(_format, _den, _n);
      _volne := not public.faktero_cislo_obsadene(_company_id, _kind, _cislo);
      exit when _volne or _n > 1000000;
    end loop;
  end if;

  return jsonb_build_object('number', _cislo, 'sequence_number', _n, 'series_id', _rad_id);
end;
$function$;

-- ───────────────────────── 2. Vydané na položkách ─────────────────────────
create or replace function public.obnov_vydane_objednavky(_so uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _firma uuid;
begin
  select company_id into _firma from public.sales_orders where id = _so;
  if not found then return; end if;

  with pol as (
    select s.id, s.position, s.quantity,
           coalesce(s.product_id::text, '') || '|' || s.name as kluc
      from public.sales_order_items s
     where s.sales_order_id = _so
  ),
  dl as (
    select dni.sales_order_item_id as id, sum(dni.quantity) as q
      from public.delivery_note_items dni
      join public.delivery_notes dn on dn.id = dni.delivery_note_id
     where dn.status = 'issued' and dni.sales_order_item_id in (select id from pol)
     group by 1
  ),
  viazane as (
    -- Nevrátený výdaj riadkov faktúr s väzbou na položku.
    select ii.sales_order_item_id as id, sum(abs(m.quantity)) as q
      from public.invoice_items ii
      join public.stock_movements m
        on m.reference_item_id = ii.id
       and m.reference_type = 'invoice'
       and m.reference_id = ii.invoice_id
       and m.type = 'faktura'
       and m.reversed_movement_id is null
     where ii.sales_order_item_id in (select id from pol)
       and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id)
     group by 1
  ),
  volne as (
    -- Riadky bez väzby na položku tejto objednávky na ostrých faktúrach
    -- objednávky: faktúra ich vydá (vydala) celé.
    select coalesce(ii.product_id::text, '') || '|' || ii.name as kluc,
           sum(abs(ii.quantity)) as q
      from public.invoice_items ii
      join public.invoices i on i.id = ii.invoice_id
     where i.sales_order_id = _so
       and i.company_id = _firma
       and i.type = 'regular'
       and i.deleted_at is null
       and i.cancelled_at is null
       and i.status in ('issued', 'sent', 'paid', 'overdue')
       and not coalesce(i.deferred_stock_issue, false)
       and (ii.sales_order_item_id is null
            or ii.sales_order_item_id not in (select id from pol))
     group by 1
  ),
  kapacita as (
    select p.id, p.kluc, p.position,
           coalesce(d.q, 0) + coalesce(f.q, 0) as pevne,
           greatest(p.quantity - coalesce(d.q, 0) - coalesce(f.q, 0), 0) as miesto
      from pol p
      left join dl d on d.id = p.id
      left join viazane f on f.id = p.id
  ),
  v as (
    select k.id,
           round(k.pevne + least(
             k.miesto,
             greatest(
               coalesce(vo.q, 0) - coalesce(sum(k.miesto) over (
                 partition by k.kluc order by k.position, k.id
                 rows between unbounded preceding and 1 preceding), 0),
               0)), 4) as q
      from kapacita k left join volne vo on vo.kluc = k.kluc
  )
  update public.sales_order_items s
     set delivered_quantity = v.q
    from v
   where v.id = s.id and s.delivered_quantity is distinct from v.q;
end;
$$;

-- ───────────────────────── 3. Rezervácie: objednané − max(vyfakturované, vydané) ─────────────────────────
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

  -- Vydané (dodacie listy + výdaj faktúr) drží databáza, nie aplikácia.
  perform public.obnov_vydane_objednavky(_so);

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
             greatest(s.quantity - greatest(coalesce(s.invoiced_quantity, 0),
                                            coalesce(s.delivered_quantity, 0)), 0) as zostava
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
      -- Všetko vyfakturované alebo vydané — rezervácia je splnená.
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

  update public.stock_reservations
     set status = 'cancelled'
   where source_document_type = 'sales_order' and source_document_id = _so
     and status = 'active' and not (stock_item_id = any(_karty));
end;
$$;

-- ───────────────────────── 4. Koľko má riadok faktúry vydať ─────────────────────────
-- Volá sa zo spúšťača faktúry (AFTER UPDATE OF status), keď už je faktúra sent/paid.
create or replace function public.faktero_vydat_za_riadok_faktury(_ii uuid)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  _soi uuid;
  _q numeric;
  _so uuid;
  _d numeric;
  _s numeric;
  _f numeric;
begin
  select ii.sales_order_item_id, abs(ii.quantity) into _soi, _q
    from public.invoice_items ii where ii.id = _ii;
  if _soi is null then return _q; end if;

  -- Súbežný dodací list na tú istú objednávku čaká.
  select s.sales_order_id into _so from public.sales_order_items s where s.id = _soi;
  if _so is null then return _q; end if;
  perform 1 from public.sales_orders where id = _so for update;

  select coalesce(sum(dni.quantity), 0) into _d
    from public.delivery_note_items dni
    join public.delivery_notes dn on dn.id = dni.delivery_note_id
   where dni.sales_order_item_id = _soi and dn.status = 'issued';
  if _d = 0 then return _q; end if;

  select coalesce(sum(abs(ii.quantity)), 0) into _s
    from public.invoice_items ii
    join public.invoices i on i.id = ii.invoice_id
   where ii.sales_order_item_id = _soi
     and i.type = 'regular' and i.deleted_at is null and i.cancelled_at is null
     and i.status in ('sent', 'paid');

  select coalesce(sum(abs(m.quantity)), 0) into _f
    from public.invoice_items ii
    join public.stock_movements m
      on m.reference_item_id = ii.id and m.reference_type = 'invoice'
     and m.reference_id = ii.invoice_id and m.type = 'faktura'
     and m.reversed_movement_id is null
   where ii.sales_order_item_id = _soi and ii.id <> _ii
     and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id);

  return greatest(0, least(_q, greatest(_d, _s) - (_d + _f)));
end;
$$;

-- ───────────────────────── 4b. Výdaj a vrátenie pri faktúre (nahradenie) ─────────────────────────
-- Vydá:   prechod do stavu sent/paid mimo koša (aj obnovenie z koša).
-- Vráti:  storno / koncept (z sent/paid) alebo presun do koša (deleted_at).
-- Vrátenie je opačný pohyb s rovnakou jednotkovou cenou aj nákladovou cenou
-- (unit_cost) ako pôvodný výdaj, na tom istom sklade, s reversed_movement_id.
-- Idempotentne: vydáva sa len riadok bez nevráteného výdaja, vracia sa len
-- nevrátený výdaj — opakovaný kôš/obnovenie nič nezdvojí.
-- Spúšťač je len na invoices (NEW/OLD stĺpce faktúry sú bezpečné).
create or replace function public.trg_invoice_stock_sync()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  _wh uuid;
  _item record;
  _m record;
  _vydat boolean;
  _vratit boolean;
  _existing_out uuid;
  _dobropis boolean;
  _typ_von public.stock_movement_type;
  _q numeric;
  _objednavky uuid[] := '{}';
  _so uuid;
begin
  if new.status is not distinct from old.status
     and new.deleted_at is not distinct from old.deleted_at then
    return new;
  end if;
  if coalesce(new.deferred_stock_issue, false) then return new; end if;
  -- Ťarchopis mení len cenu; zálohy sú výzva na platbu, tovar vydá až vyúčtovacia faktúra.
  if new.type::text in ('debit_note', 'proforma', 'advance_payment') then return new; end if;

  _vydat := new.status in ('sent', 'paid') and new.deleted_at is null
            and (coalesce(old.status::text, '') not in ('sent', 'paid') or old.deleted_at is not null);
  _vratit := (new.status in ('cancelled', 'draft') and new.status is distinct from old.status)
             or (new.deleted_at is not null and old.deleted_at is null);
  if not (_vydat or _vratit) then return new; end if;

  -- Dobropis tovar vracia na sklad, faktúra ho vydáva.
  _dobropis := new.type::text = 'credit_note';
  _typ_von := case when _dobropis then 'dobropis'::public.stock_movement_type else 'faktura'::public.stock_movement_type end;

  if _vratit then
    perform public.faktero_vrat_sklad_faktury(new.id, new.company_id, new.invoice_number,
      case when _dobropis then 'Auto: storno dobropisu ' else 'Auto: storno faktúry ' end);
  else
    _wh := public.default_warehouse_id(new.company_id);
    if _wh is null then return new; end if;
    for _item in
      select ii.id as item_id, ii.stock_item_id, abs(ii.quantity) as quantity, ii.unit_price
      from public.invoice_items ii
      where ii.invoice_id = new.id and ii.stock_item_id is not null and ii.quantity <> 0
    loop
      select m.id into _existing_out
      from public.stock_movements m
      where m.company_id = new.company_id
        and m.reference_type = 'invoice'
        and m.reference_id = new.id
        and m.reference_item_id = _item.item_id
        and m.type = _typ_von
        and m.reversed_movement_id is null
        and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id)
      order by m.created_at desc limit 1;
      if _existing_out is not null then continue; end if;

      -- Riadok z objednávky: časť, ktorú už vydal dodací list, druhýkrát nevydá.
      _q := _item.quantity;
      if not _dobropis then
        _q := public.faktero_vydat_za_riadok_faktury(_item.item_id);
      end if;
      if _q > 0 then
        insert into public.stock_movements(
          company_id, warehouse_id, stock_item_id, type, quantity, unit_price, total_value,
          reference_type, reference_id, reference_item_id,
          source_document_type, source_document_id, note, job_id)
        values (new.company_id, _wh, _item.stock_item_id, _typ_von, _q, _item.unit_price,
          _q * _item.unit_price, 'invoice', new.id, _item.item_id,
          'invoice', new.id,
          case when _dobropis then 'Auto: dobropis ' else 'Auto: faktúra ' end || new.invoice_number,
          new.job_id);
      end if;
    end loop;
  end if;

  -- Vydané a rezervácie dotknutých objednávok. Chyba objednávky nesmie
  -- zablokovať faktúru (rovnako ako trg_invoices_vybavenie_objednavky).
  select coalesce(array_agg(distinct s.sales_order_id), '{}') into _objednavky
    from public.invoice_items ii
    join public.sales_order_items s on s.id = ii.sales_order_item_id
   where ii.invoice_id = new.id;
  if array_length(_objednavky, 1) is not null then
    begin
      foreach _so in array _objednavky loop
        perform public.synchronizuj_rezervacie_objednavky(_so);
      end loop;
    exception when others then
      raise warning 'Vydané množstvo objednávky sa neprepočítalo (faktúra %): %', new.id, sqlerrm;
    end;
  end if;

  return new;
end
$function$;

-- Vráti na sklad všetko, čo faktúra (dobropis) vydala a ešte nevrátila.
-- Opačný typ (faktura ↔ dobropis), rovnaký sklad, cena aj unit_cost.
create or replace function public.faktero_vrat_sklad_faktury(_inv uuid, _company uuid, _cislo text, _popis text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _m record;
begin
  for _m in
    select m.* from public.stock_movements m
     where m.company_id = _company
       and m.reference_type = 'invoice' and m.reference_id = _inv
       and m.type in ('faktura', 'dobropis')
       and m.reversed_movement_id is null
       and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id)
     order by m.created_at, m.id
  loop
    insert into public.stock_movements(
      company_id, warehouse_id, stock_item_id, type, quantity, unit_price, total_value, unit_cost,
      reference_type, reference_id, reference_item_id, reversed_movement_id,
      source_document_type, source_document_id, note, job_id)
    values (_m.company_id, _m.warehouse_id, _m.stock_item_id,
      case when _m.type = 'faktura' then 'dobropis'::public.stock_movement_type
           else 'faktura'::public.stock_movement_type end,
      abs(_m.quantity), _m.unit_price, abs(_m.quantity) * _m.unit_price, _m.unit_cost,
      'invoice', _inv, _m.reference_item_id, _m.id,
      'invoice', _inv, _popis || coalesce(_cislo, ''), _m.job_id);
  end loop;
end;
$$;

drop trigger if exists trg_invoice_stock_sync on public.invoices;
create trigger trg_invoice_stock_sync
  after update of status, deleted_at on public.invoices
  for each row execute function public.trg_invoice_stock_sync();

-- Úplné zmazanie faktúry (vysypanie koša): pred zmazaním vráti nevrátený výdaj.
-- Faktúra v koši už vrátená je — druhýkrát sa nevracia (pohyby sú v páre).
create or replace function public.trg_invoice_stock_delete()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.faktero_vrat_sklad_faktury(old.id, old.company_id, old.invoice_number,
    case when old.type::text = 'credit_note' then 'Auto: zmazanie dobropisu ' else 'Auto: zmazanie faktúry ' end);
  return old;
end
$function$;

drop trigger if exists trg_invoice_stock_delete on public.invoices;
create trigger trg_invoice_stock_delete
  before delete on public.invoices
  for each row execute function public.trg_invoice_stock_delete();

-- ───────────────────────── 5. Vystavenie a storno dodacieho listu ─────────────────────────
-- _polozky: [{"sales_order_item_id": uuid, "quantity": number}, …]
create or replace function public.vystav_dodaci_list(
  _so uuid,
  _polozky jsonb,
  _datum date default null,
  _s_cenami boolean default null,
  _poznamka text default null,
  _series_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _o record;
  _wh uuid;
  _den date := coalesce(_datum, (now() at time zone 'Europe/Bratislava')::date);
  _cislo jsonb;
  _dl uuid;
  _p record;
  _karta uuid;
  _track boolean;
  _dni uuid;
  _pozicia integer := 0;
  _pocet integer := 0;
begin
  if _uid is not null and not public.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;

  select id, company_id, status::text as stav, deleted_at, customer_id, customer_name,
         order_number, job_id
    into _o from public.sales_orders where id = _so for update;
  if not found or _o.deleted_at is not null then
    raise exception 'Objednávka sa nenašla.' using errcode = 'P0002';
  end if;
  if _uid is not null and (
       not public.is_company_member(_o.company_id, _uid)
       or not (_o.company_id = any (public.firmy_s_pravom('faktury', true)))) then
    raise exception 'Objednávka sa nenašla.' using errcode = 'P0002';
  end if;
  if _o.stav in ('draft', 'cancelled') then
    raise exception 'Dodací list sa dá vystaviť len z potvrdenej objednávky.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(_polozky) is distinct from 'array' then
    raise exception 'Chýbajú položky dodacieho listu.' using errcode = '22023';
  end if;

  _wh := public.default_warehouse_id(_o.company_id);

  -- Aktuálne vydané (dodacie listy + výdaj faktúr s väzbou + riadky faktúr
  -- bez väzby, ktoré faktúra vydá celé) — limit „objednané − vydané“ (bod 2).
  perform public.obnov_vydane_objednavky(_so);

  _cislo := public.faktero_next_series_number(_o.company_id, 'delivery_note', _series_id, _den);

  insert into public.delivery_notes
    (company_id, sales_order_id, customer_id, customer_name, delivery_note_number,
     number_series_id, issue_date, warehouse_id, s_cenami, note, created_by)
  values
    (_o.company_id, _so, _o.customer_id, _o.customer_name, _cislo->>'number',
     nullif(_cislo->>'series_id', '')::uuid, _den, _wh,
     coalesce(_s_cenami, (select dodaci_list_s_cenami from public.companies where id = _o.company_id), false),
     nullif(btrim(coalesce(_poznamka, '')), ''), _uid)
  returning id into _dl;

  for _p in
    select s.*, z.mnozstvo
      from (select (e->>'sales_order_item_id')::uuid as soi,
                   sum((e->>'quantity')::numeric) as mnozstvo
              from jsonb_array_elements(_polozky) e
             group by 1) z
      join public.sales_order_items s on s.id = z.soi and s.sales_order_id = _so
     where z.mnozstvo > 0
     order by s.position, s.id
  loop
    if _p.mnozstvo > greatest(_p.quantity - coalesce(_p.delivered_quantity, 0), 0) + 0.00005 then
      raise exception 'Položka „%“: vydať sa dá najviac % (objednané %, už vydané %).',
        _p.name, trim_scale(greatest(_p.quantity - coalesce(_p.delivered_quantity, 0), 0)),
        trim_scale(_p.quantity), trim_scale(coalesce(_p.delivered_quantity, 0))
        using errcode = 'P0001';
    end if;

    _karta := coalesce(
      _p.stock_item_id,
      (select si.id from public.stock_items si
        where si.company_id = _o.company_id and si.product_id = _p.product_id
          and _p.product_id is not null and si.archived_at is null
        order by si.created_at, si.id limit 1));
    select track_stock into _track from public.stock_items where id = _karta and company_id = _o.company_id;
    if not found then _karta := null; _track := false; end if;

    insert into public.delivery_note_items
      (delivery_note_id, sales_order_item_id, stock_item_id, product_id, position, name,
       description, unit, quantity, unit_price, vat_rate)
    values
      (_dl, _p.id, _karta, _p.product_id, _pozicia, _p.name, _p.description, _p.unit,
       _p.mnozstvo, coalesce(_p.unit_price, 0), coalesce(_p.vat_rate, 0))
    returning id into _dni;
    _pozicia := _pozicia + 1;
    _pocet := _pocet + 1;

    -- Výdajka: ako faktúra — pohyb pre každú kartu (validácia stráži záporný stav
    -- len pri sledovanej zásobe). Ocenenie doplní stock_movement_cost_snapshot.
    if _karta is not null then
      if _wh is null then
        raise exception 'Firma nemá sklad — dodací list nemá z čoho vydať tovar.' using errcode = 'P0001';
      end if;
      insert into public.stock_movements
        (company_id, warehouse_id, stock_item_id, type, quantity, unit_price, total_value,
         reference_type, reference_id, reference_item_id,
         source_document_type, source_document_id, note, job_id, created_by)
      values
        (_o.company_id, _wh, _karta, 'vydaj', _p.mnozstvo, coalesce(_p.unit_price, 0),
         _p.mnozstvo * coalesce(_p.unit_price, 0),
         'delivery_note', _dl, _dni, 'delivery_note', _dl,
         'Dodací list ' || (_cislo->>'number') || coalesce(' (objednávka ' || _o.order_number || ')', ''),
         _o.job_id, _uid);
    end if;
  end loop;

  if _pocet = 0 then
    raise exception 'Dodací list musí mať aspoň jednu položku s množstvom.' using errcode = 'P0001';
  end if;

  perform public.synchronizuj_rezervacie_objednavky(_so);
  return jsonb_build_object('id', _dl, 'number', _cislo->>'number');
end;
$$;

create or replace function public.stornuj_dodaci_list(_dl uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _d record;
  _m record;
  _chyba text;
begin
  if _uid is not null and not public.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  select * into _d from public.delivery_notes where id = _dl;
  if not found then raise exception 'Dodací list sa nenašiel.' using errcode = 'P0002'; end if;
  if _uid is not null and (
       not public.is_company_member(_d.company_id, _uid)
       or not (_d.company_id = any (public.firmy_s_pravom('faktury', true)))) then
    raise exception 'Dodací list sa nenašiel.' using errcode = 'P0002';
  end if;
  perform 1 from public.sales_orders where id = _d.sales_order_id for update;
  select * into _d from public.delivery_notes where id = _dl for update;
  if _d.status = 'cancelled' then return; end if;

  -- Vyfakturovaný tovar, ktorý faktúra kvôli tomuto listu sama nevydala,
  -- by po storne ostal nevydaný. Najprv treba stornovať faktúru.
  perform public.obnov_vydane_objednavky(_d.sales_order_id);
  select string_agg(format('„%s“', s.name), ', ') into _chyba
    from (select dni.sales_order_item_id as soi, sum(dni.quantity) as q
            from public.delivery_note_items dni where dni.delivery_note_id = _dl group by 1) x
    join public.sales_order_items s on s.id = x.soi
   where (select coalesce(sum(dni2.quantity), 0)
            from public.delivery_note_items dni2
            join public.delivery_notes dn2 on dn2.id = dni2.delivery_note_id
           where dni2.sales_order_item_id = s.id and dn2.status = 'issued')
         - x.q
         + (select coalesce(sum(abs(m.quantity)), 0)
              from public.invoice_items ii
              join public.stock_movements m
                on m.reference_item_id = ii.id and m.reference_type = 'invoice'
               and m.reference_id = ii.invoice_id and m.type = 'faktura'
               and m.reversed_movement_id is null
             where ii.sales_order_item_id = s.id
               and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id))
         + 0.00005 <
         (select coalesce(sum(abs(ii.quantity)), 0)
            from public.invoice_items ii
            join public.invoices i on i.id = ii.invoice_id
           where ii.sales_order_item_id = s.id
             and i.type = 'regular' and i.deleted_at is null and i.cancelled_at is null
             and i.status in ('sent', 'paid'));
  if _chyba is not null then
    raise exception 'Tovar z dodacieho listu (%) už vyfakturovala faktúra a zo skladu ho nevydala druhýkrát. Najprv stornujte faktúru.', _chyba
      using errcode = 'P0001';
  end if;

  for _m in
    select m.* from public.stock_movements m
     where m.reference_type = 'delivery_note' and m.reference_id = _dl and m.type = 'vydaj'
       and m.reversed_movement_id is null
       and not exists (select 1 from public.stock_movements r where r.reversed_movement_id = m.id)
  loop
    insert into public.stock_movements
      (company_id, warehouse_id, stock_item_id, type, quantity, unit_price, total_value, unit_cost,
       reference_type, reference_id, reference_item_id, reversed_movement_id,
       source_document_type, source_document_id, note, job_id, created_by)
    values
      (_m.company_id, _m.warehouse_id, _m.stock_item_id, 'oprava', abs(_m.quantity), _m.unit_price,
       abs(_m.quantity) * _m.unit_price, _m.unit_cost,
       'delivery_note', _dl, _m.reference_item_id, _m.id,
       'delivery_note', _dl, 'Storno dodacieho listu ' || _d.delivery_note_number, _m.job_id, _uid);
  end loop;

  update public.delivery_notes
     set status = 'cancelled', cancelled_at = now(), cancelled_by = _uid
   where id = _dl;

  perform public.synchronizuj_rezervacie_objednavky(_d.sales_order_id);
end;
$$;

-- ───────────────────────── Práva ─────────────────────────
revoke all on function public.obnov_vydane_objednavky(uuid) from public, anon, authenticated;
revoke all on function public.synchronizuj_rezervacie_objednavky(uuid) from public, anon, authenticated;
revoke all on function public.faktero_vydat_za_riadok_faktury(uuid) from public, anon, authenticated;
revoke all on function public.trg_invoice_stock_sync() from public, anon, authenticated;
revoke all on function public.trg_invoice_stock_delete() from public, anon, authenticated;
revoke all on function public.faktero_vrat_sklad_faktury(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.vystav_dodaci_list(uuid, jsonb, date, boolean, text, uuid) from public, anon;
grant execute on function public.vystav_dodaci_list(uuid, jsonb, date, boolean, text, uuid) to authenticated, service_role;
revoke all on function public.stornuj_dodaci_list(uuid) from public, anon;
grant execute on function public.stornuj_dodaci_list(uuid) to authenticated, service_role;

-- Existujúce objednávky (ostrá DB 0) — vydané a rezervácie podľa nových pravidiel.
do $$
declare _r record;
begin
  for _r in select id from public.sales_orders where deleted_at is null loop
    perform public.synchronizuj_rezervacie_objednavky(_r.id);
  end loop;
end $$;
