-- Denná synchronizácia so Sociálnou poisťovňou: ping (OFFLINE token neprepadne
-- po 30 dňoch nečinnosti), saldokonto, chyby, ePN/ND do sp_cache, upozornenia.
-- Jeden beh hooku trvá najviac ~22 s (nginx reže po 30 s) a spracuje pripojenia,
-- ktoré sa najdlhšie nesynchronizovali; pripojenie synchronizované za posledných
-- 20 hodín preskočí. Preto beží niekoľkokrát za ráno (4:05–6:35 UTC každých 30 min).
--
-- Príkaz sa prevezme z existujúceho hooku (token cronu sa v migrácii nevypisuje,
-- vzor 20261028185936_podpora_pristupy_cron_hook) — ten má timeout_milliseconds 300000
-- (pamäť faktero-pgnet-cron-timeout).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'faktero-socpoist-sync') then
    perform cron.unschedule('faktero-socpoist-sync');
  end if;
end $$;

select cron.schedule(
  'faktero-socpoist-sync',
  '5,35 4-6 * * *',
  replace(
    (select command from cron.job where jobname = 'faktero-zamestnanci-pripomienky-daily'),
    '/api/public/hooks/zamestnanci-pripomienky',
    '/api/public/hooks/socpoist-sync'
  )
);
