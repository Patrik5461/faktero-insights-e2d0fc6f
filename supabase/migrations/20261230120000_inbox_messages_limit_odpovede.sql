-- Doklady e-mailom: mail nad limit (30 príloh, 20 MB na prílohu, 22 MB spolu)
-- — odpoveď odosielateľovi a jedna pripomienka po 20 h (Tony 30. 12. 2026).
-- Len pridané stĺpce, nič existujúce sa nemení. Kód bez nich funguje ďalej,
-- len neodpovedá (mail-limit.server.ts). Poradie: táto migrácia → kód →
-- 20261230120100_cron_mail_limit_pripomienky.sql.

alter table public.inbox_messages
  add column if not exists limit_prekroceny jsonb,
  add column if not exists limit_odpoved_at timestamptz,
  add column if not exists limit_pripomienka_at timestamptz;

comment on column public.inbox_messages.limit_prekroceny is
  'Mail prekročil limit príjmu: čo (počet/veľké/celkom), čo sa spracovalo a nie, stav odpovede a pripomienky (mail-limit.ts).';
comment on column public.inbox_messages.limit_odpoved_at is
  'Kedy sa odoslala (zabrala) odpoveď o limite — najviac jedna na mail.';
comment on column public.inbox_messages.limit_pripomienka_at is
  'Kedy sa vybavila pripomienka (poslaná alebo nepotrebná) — najviac jedna.';

-- Cron hľadá čakajúce pripomienky a hodinové stropy odpovedí; riadkov s
-- limitom je málo, tak čiastočný index.
create index if not exists inbox_messages_limit_odpoved_idx
  on public.inbox_messages (limit_odpoved_at)
  where limit_odpoved_at is not null;

-- Najviac jedna odpoveď o limite na jeden prijatý mail, aj keď Resend webhook
-- doručí ten istý mail dvakrát súbežne (dva riadky): druhé zabratie
-- (update limit_odpoved_at) skončí chybou 23505 a odpoveď neodíde.
-- Existujúce riadky majú limit_odpoved_at null, takže index nič nezablokuje.
create unique index if not exists inbox_messages_limit_odpoved_mail_key
  on public.inbox_messages (provider_email_id)
  where limit_odpoved_at is not null;
