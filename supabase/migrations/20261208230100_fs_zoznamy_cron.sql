-- Denný cron pre zoznamy Finančnej správy (hook /api/public/hooks/fs-zoznamy).
--
-- FS zverejňuje súbory okolo 1:40–2:00 SEČ; beh o 3:15 UTC (4:15/5:15 v
-- Bratislave) ich má istotne čerstvé. Hook odpovedá hneď (202) a import robí
-- na pozadí (minúty), takže pg_net čaká len na prijatie — timeout 30 s.
-- Token sa prevezme z existujúceho jobu, aby nebol v gite.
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

  if exists (select 1 from cron.job where jobname = 'faktero-fs-zoznamy') then
    perform cron.unschedule('faktero-fs-zoznamy');
  end if;

  perform cron.schedule(
    'faktero-fs-zoznamy',
    '15 3 * * *',
    format($c$
  SELECT net.http_post(
    url := 'https://www.faktero.sk/api/public/hooks/fs-zoznamy',
    headers := jsonb_build_object('Content-Type','application/json','x-faktero-cron-token',%L),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$c$, _token)
  );
end $$;

-- Prvé naplnenie hneď po nasadení (zo servera):
--   curl -X POST https://www.faktero.sk/api/public/hooks/fs-zoznamy \
--     -H "x-faktero-cron-token: $FAKTERO_CRON_TOKEN" -H 'content-type: application/json' -d '{}'
-- Stav:
--   curl https://www.faktero.sk/api/public/hooks/fs-zoznamy -H "x-faktero-cron-token: $FAKTERO_CRON_TOKEN"
