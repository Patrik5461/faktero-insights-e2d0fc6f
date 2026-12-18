-- Meno a kontakt v pätičke vydanej faktúry („Vystavil“, „Telefón“, „E-mail“)
-- zmenený administrátorom firmy pri vystavení alebo oprave (Tony 18. 12. 2026).
--
-- NULL = ako doteraz: meno z profilu autora (bez neho meno firmy), telefón
-- a e-mail z firmy. Web ostáva vždy z firmy. Kód ukladá hodnotu len vtedy,
-- keď sa líši od predvolenej (kontaktNaUlozenie v pata-dokladu.ts).
--
-- Stĺpce nie sú účtovné: zámok Pohody (zamok_odovzdanej_faktury) aj zámok
-- obdobia (guard_locked_period) vymenúvajú chránené stĺpce, tieto medzi nimi
-- nie sú, takže sa dajú zmeniť aj na odovzdanej / uzamknutej faktúre.
-- RLS a granty stĺpce dedia z tabuľky.
--
-- Pozn.: faktero_invoice_pdf_hash berie celý riadok faktúry, takže nové
-- kľúče (null) zmenia hash každej faktúry — uložené PDF sa raz nakreslí
-- znova pri najbližšom otvorení/odoslaní (obsah rovnaký).

alter table public.invoices add column if not exists vystavil_meno text;
alter table public.invoices add column if not exists vystavil_telefon text;
alter table public.invoices add column if not exists vystavil_email text;

alter table public.invoices drop constraint if exists invoices_vystavil_kontakt_dlzka;
alter table public.invoices add constraint invoices_vystavil_kontakt_dlzka check (
  coalesce(char_length(vystavil_meno), 0) <= 200
  and coalesce(char_length(vystavil_telefon), 0) <= 200
  and coalesce(char_length(vystavil_email), 0) <= 200
);

-- Meniť ich smie len správca firmy (owner, admin, accountant = is_company_admin).
-- Bežnému členovi sa zmena potichu zahodí (vloženie → NULL, úprava → pôvodná
-- hodnota), aby mu nezlyhalo vystavenie ani uloženie faktúry. Bez auth.uid()
-- (servisný kľúč: API, MCP, cron, opakované faktúry) prejde.
create or replace function public.faktero_vystavil_kontakt_spravca()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    return new;
  end if;
  if public.is_company_admin(new.company_id, _uid) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.vystavil_meno := null;
    new.vystavil_telefon := null;
    new.vystavil_email := null;
  else
    new.vystavil_meno := old.vystavil_meno;
    new.vystavil_telefon := old.vystavil_telefon;
    new.vystavil_email := old.vystavil_email;
  end if;
  return new;
end
$$;

revoke all on function public.faktero_vystavil_kontakt_spravca() from public, anon, authenticated;

-- Názov „invoices_v…“ je abecedne pred trg_invoices_invalidate_pdf, takže
-- vrátená hodnota sa už nepočíta ako zmena PDF.
drop trigger if exists invoices_vystavil_kontakt_spravca on public.invoices;
create trigger invoices_vystavil_kontakt_spravca
  before insert or update of vystavil_meno, vystavil_telefon, vystavil_email on public.invoices
  for each row execute function public.faktero_vystavil_kontakt_spravca();
