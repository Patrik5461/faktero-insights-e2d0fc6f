-- Prijíma odberateľ eFaktúru (Peppol)? — výsledok overenia na karte odberateľa.
--
--   peppol_id              ručne zadané Peppol ID („0245:2020123456“); má
--                          prednosť pred ID odvodeným z DIČ / IČ DPH (odoslanie,
--                          kontrola aj XML ho čítajú cez customer_id faktúry)
--   efaktura_stav          ano / nie / neznamy (výpadok overenia) / chyba (neplatné ID)
--   efaktura_poskytovatel  O= z certifikátu prístupového bodu (napr. „Kaja Solutions s.r.o.“)
--   efaktura_overene_at    kedy sa naposledy zistilo ano/nie/chyba
--
-- Zapisuje ich server (efaktura-odberatela.server.ts) po overení prístupu;
-- RLS na customers ostáva, ako je. Spúšťače na customers (set_updated_at,
-- guard_customer_price_group, faktero_enforce_write pri INSERT) sa nových
-- stĺpcov netýkajú; customers sa do testovacích kópií nezrkadlí.
alter table public.customers
  add column if not exists peppol_id text,
  add column if not exists efaktura_stav text,
  add column if not exists efaktura_poskytovatel text,
  add column if not exists efaktura_overene_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.customers'::regclass and conname = 'customers_efaktura_stav_check'
  ) then
    alter table public.customers
      add constraint customers_efaktura_stav_check
      check (efaktura_stav is null or efaktura_stav in ('ano', 'nie', 'neznamy', 'chyba'));
  end if;
end $$;

comment on column public.customers.peppol_id is
  'Ručne zadané Peppol ID odberateľa (schéma:identifikátor) — prednosť pred odvodeným z DIČ.';
comment on column public.customers.efaktura_stav is
  'Prijíma eFaktúru: ano / nie / neznamy (overenie zlyhalo) / chyba (neplatné ID).';
comment on column public.customers.efaktura_poskytovatel is
  'Poskytovateľ eFaktúry (O= z certifikátu prístupového bodu Peppol).';
comment on column public.customers.efaktura_overene_at is
  'Posledné úspešné overenie v sieti Peppol (nočný beh: do 31. 1. 2027 po 7 dňoch, potom po 30).';

-- Nočný beh vyberá najstaršie overenia.
create index if not exists customers_efaktura_overene_at_idx
  on public.customers (efaktura_overene_at)
  where deleted_at is null;

-- Nočný cron: hook odpovie hneď (202) a overuje na pozadí, pg_net čaká len
-- na prijatie — timeout 30 s. Token sa prevezme z existujúceho jobu, aby
-- nebol v gite. 2:40 UTC (3:40/4:40 v Bratislave), mimo bánk a FS zoznamov.
do $$
declare
  _token text;
begin
  select substring(command from $r$'x-faktero-cron-token'\s*,\s*'([^']+)'$r$)
    into _token
  from cron.job
  where jobname = 'faktero-stock-alerts-daily';
  if _token is null then
    raise exception 'Token cronu sa nepodarilo prevziať z faktero-stock-alerts-daily';
  end if;

  if exists (select 1 from cron.job where jobname = 'faktero-efaktura-odberatelia') then
    perform cron.unschedule('faktero-efaktura-odberatelia');
  end if;

  perform cron.schedule(
    'faktero-efaktura-odberatelia',
    '40 2 * * *',
    format($c$
  SELECT net.http_post(
    url := 'https://www.faktero.sk/api/public/hooks/efaktura-odberatelia',
    headers := jsonb_build_object('Content-Type','application/json','x-faktero-cron-token',%L),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$c$, _token)
  );
end $$;

-- Prvé hromadné overenie po nasadení (zo servera):
--   node scripts/efaktura-overenie-odberatelov.mjs            (nanečisto — počty)
--   node scripts/efaktura-overenie-odberatelov.mjs --naostro  (spustí a doptáva sa)
