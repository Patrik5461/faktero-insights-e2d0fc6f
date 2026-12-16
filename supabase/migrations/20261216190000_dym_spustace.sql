-- Dymová skúška spúšťačov (Patrik 16. 12. 2026 „nech sa toto už nestane“):
-- po úprave spúšťača sa 16. 12. hodinu nedali vystaviť faktúry („record new
-- has no field role“). Funkcia pre každú tabuľku so spúšťačom vezme jeden
-- skutočný riadok, skúsi ho skopírovať (INSERT — BEFORE spúšťače) a prepísať
-- sám na seba (UPDATE — BEFORE aj AFTER), všetko v podtransakcii, ktorá sa
-- vždy vráti späť. Hlási len chyby kódu (chýbajúci stĺpec, funkcia, typ…),
-- nie obchodné pravidlá (P0001, unikátnosť, NOT NULL, FK).
create or replace function public.faktero_dym_spustace()
returns table (tabulka text, operacia text, kod text, chyba text)
language plpgsql security definer set search_path to 'public' as $function$
declare
  t record;
  op text;
  stav text;
  sprava text;
  stlpec text;
begin
  for t in
    select distinct c.oid, c.relname
    from pg_trigger g join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and not g.tgisinternal and c.relkind = 'r'
  loop
    select a.attname into stlpec from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1;
    foreach op in array array['INSERT', 'UPDATE'] loop
      begin
        if op = 'INSERT' then
          execute format('insert into public.%I select * from public.%I limit 1', t.relname, t.relname);
        else
          execute format('update public.%I x set %I = x.%I where x.ctid = (select ctid from public.%I limit 1)',
            t.relname, stlpec, stlpec, t.relname);
        end if;
        raise exception using errcode = 'XX999', message = 'dym-ok';
      exception when others then
        get stacked diagnostics stav = returned_sqlstate, sprava = message_text;
        if (stav like '42%' and stav <> '428C9') or stav like '0A%' or stav = 'XX000'
           or (stav like '22%' and stav <> '22P02') then
          tabulka := t.relname; operacia := op; kod := stav; chyba := sprava;
          return next;
        end if;
      end;
    end loop;
  end loop;
end
$function$;

revoke all on function public.faktero_dym_spustace() from public, anon, authenticated;

grant execute on function public.faktero_dym_spustace() to service_role;
