-- Import zoznamov FS o 2:00 v noci (Bratislava, zimný čas = 1:00 UTC), predtým 3:15 UTC.
-- Patrik 8. 12. 2026: „ťahanie údajov z finančnej správy o 2 v noci“.
-- Aplikované ručne cez cron.alter_job (verzie migrácií nesedia — pamäť
-- faktero-migracie-verzie-nesedia). V letnom čase beží o 3:00 SELČ.
-- Pozn.: FS zverejňuje súbory okolo 1:40–2:00 SEČ; nezmenený súbor sa
-- vďaka ETagu nesťahuje, takže najhoršie sa načíta zoznam o deň starší.
select cron.alter_job(jobid, schedule := '0 1 * * *')
  from cron.job where jobname = 'faktero-fs-zoznamy';
