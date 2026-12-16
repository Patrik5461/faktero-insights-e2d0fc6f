-- Číselný rad v Pohode pre jednotlivé splátky (Timotea, 16. 12. 2026).
--
-- Účtovníčka má v Pohode pre každý rok iný rad Ostatných záväzkov (26ZAV,
-- 27ZAV…). Rad sa dá nastaviť označeným splátkam („Vlastné kódy vybraným“)
-- a má prednosť pred radom kalendára (financing_contracts.pohoda_rad), ktorý
-- môže obsahovať zástupný rok {RR}/{RRRR}. Prázdne = ako kalendár.
--
-- Práva: financing_installments má práva na úrovni tabuľky (authenticated
-- SELECT/INSERT/UPDATE/DELETE) a RLS na riadky — nový stĺpec ich preberá,
-- samostatný GRANT na stĺpec netreba.

alter table public.financing_installments
  add column if not exists pohoda_rad text;

alter table public.financing_installments
  drop constraint if exists financing_installments_pohoda_rad_dlzka;
alter table public.financing_installments
  add constraint financing_installments_pohoda_rad_dlzka
  check (pohoda_rad is null or char_length(pohoda_rad) <= 20);

comment on column public.financing_installments.pohoda_rad is
  'Číselný rad Ostatných záväzkov v Pohode len pre túto splátku (prebíja financing_contracts.pohoda_rad); môže obsahovať {RR}/{RRRR}.';
