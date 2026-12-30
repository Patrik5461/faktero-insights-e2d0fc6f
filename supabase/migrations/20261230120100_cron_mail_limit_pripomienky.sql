-- Cron pre pripomienky k mailom nad limit (hook /api/public/hooks/mail-limit-pripomienky).
-- Aplikovať AŽ PO nasadení kódu s týmto hookom (inak by každých 15 min dostal 404).
-- Príkaz sa skladá z existujúcej úlohy faktero-webhook-outbox, aby sa cron token
-- nemusel písať do repozitára; timeout 60 s (pg_net má inak 5 s), hook sám
-- končí do ~20 s kvôli nginxu.

do $$
declare
  v_cmd text;
begin
  select command into v_cmd from cron.job where jobname = 'faktero-webhook-outbox';
  if v_cmd is null or position('/api/public/hooks/webhook-outbox' in v_cmd) = 0 then
    raise exception 'chýba vzor faktero-webhook-outbox — cron nezaložený';
  end if;
  v_cmd := replace(v_cmd, '/api/public/hooks/webhook-outbox', '/api/public/hooks/mail-limit-pripomienky');
  if position('timeout_milliseconds' in v_cmd) = 0 then
    raise exception 'vzor nemá timeout_milliseconds';
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'faktero-mail-limit-pripomienky';
  perform cron.schedule('faktero-mail-limit-pripomienky', '*/15 * * * *', v_cmd);
end $$;
