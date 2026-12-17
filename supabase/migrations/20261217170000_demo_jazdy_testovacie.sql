-- Demo jazdy v testovacích firmách (Patrik 17. 12. 2026): „v knihe jázd nech
-- je testovacia firma, nech ju má každý a nech sú tam demo jazdy“.
-- Každá testovacia firma (companies.testovacia_pre is not null) dostane jedno
-- ukážkové vozidlo a ukážkové služobné jazdy za posledné 4 týždne. Len ak ešte
-- nemá žiadne vozidlo — skutočné skúšobné údaje používateľa sa neprepisujú.
-- Nové testovacie firmy (aj po „Vymazať údaje“) dostanú demo spúšťačom.
create or replace function public.faktero_demo_jazdy(_company_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _vozidlo uuid;
  _km numeric := 48230;
  _den date;
  _n integer := 0;
  _i integer := 0;
  _odkial text[] := array['Bratislava, Mlynské nivy','Trnava, Hlavná','Bratislava, Mlynské nivy','Nitra, Štefánikova',
                          'Bratislava, Mlynské nivy','Senec, Lichnerova','Bratislava, Mlynské nivy','Bratislava, Einsteinova'];
  _kam text[] := array['Trnava, Hlavná','Bratislava, Mlynské nivy','Nitra, Štefánikova','Bratislava, Mlynské nivy',
                       'Senec, Lichnerova','Bratislava, Mlynské nivy','Bratislava, Einsteinova','Bratislava, Mlynské nivy'];
  _ucel text[] := array['Stretnutie s klientom','Návrat z rokovania','Obhliadka zákazky','Návrat z obhliadky',
                        'Dodanie tovaru','Návrat','Nákup materiálu','Návrat'];
  _km_trasy numeric[] := array[47, 48, 92, 91, 27, 26, 9, 9];
  _j integer;
begin
  if not exists (select 1 from public.companies where id = _company_id and testovacia_pre is not null) then
    return 0; -- len testovacie firmy
  end if;
  if exists (select 1 from public.vehicles where company_id = _company_id) then
    return 0; -- už má vlastné vozidlá — neprepisovať
  end if;
  insert into public.vehicles (company_id, name, license_plate, fuel_type, consumption_l_100km, initial_odometer, active, znacka, model, vodic, poznamka)
  values (_company_id, 'Škoda Octavia (ukážka)', 'DEMO 001', 'diesel', 5.2, _km, true, 'Škoda', 'Octavia', 'Ján Ukážkový',
          'Ukážkové vozidlo testovacej firmy — dá sa upraviť alebo zmazať.')
  returning id into _vozidlo;
  -- pracovné dni za posledné 4 týždne, každý druhý deň jedna cesta tam a späť
  for _den in select d::date from generate_series(current_date - 28, current_date - 1, interval '1 day') d
              where extract(isodow from d) < 6 loop
    _i := _i + 1;
    if _i % 2 = 0 then continue; end if;
    for k in 0..1 loop
      _j := (_n % 8) + 1;
      insert into public.trips (company_id, vehicle_id, driver_name, trip_date, start_location, end_location, purpose,
                                start_odometer, end_odometer, distance_km, classification, note, external_source)
      values (_company_id, _vozidlo, 'Ján Ukážkový', _den, _odkial[_j], _kam[_j], _ucel[_j], _km, _km + _km_trasy[_j],
              _km_trasy[_j], 'business', 'Ukážková jazda', 'demo');
      _km := _km + _km_trasy[_j];
      _n := _n + 1;
    end loop;
  end loop;
  return _n;
end;
$function$;

revoke all on function public.faktero_demo_jazdy(uuid) from public, anon, authenticated;
grant execute on function public.faktero_demo_jazdy(uuid) to service_role;

create or replace function public.companies_demo_jazdy()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.testovacia_pre is not null then
    begin
      perform public.faktero_demo_jazdy(new.id);
    exception when others then
      -- Demo nesmie nikdy zablokovať založenie testovacej firmy.
      raise warning 'demo jazdy pre % zlyhali: %', new.id, sqlerrm;
    end;
  end if;
  return null;
end;
$function$;

drop trigger if exists zzz_companies_demo_jazdy on public.companies;
create trigger zzz_companies_demo_jazdy after insert on public.companies
  for each row execute function public.companies_demo_jazdy();
