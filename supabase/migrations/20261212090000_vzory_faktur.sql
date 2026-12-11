-- Päť vzorov faktúry s vlastným rozložením (Tony 11. 12. 2026): ramikovy,
-- minimalisticky, tabulkovy, farebny, pasovy (pdf-vzory.server.ts,
-- vzhlad-faktury.ts). Staré tri vzhľady ostávajú; NULL sa kreslí ako
-- „moderny“ a default novej firmy „klasicky“ sa nemení.
--
-- Vzor zvolený len pri tlači či stiahnutí PDF sa nikam neukladá — ide ako
-- parameter serverovej funkcie a PDF sa kreslí do vlastného súboru vedľa
-- uloženého (invoice-pdf.server.ts).
alter table public.companies drop constraint if exists companies_invoice_vzhlad_platny;
alter table public.companies add constraint companies_invoice_vzhlad_platny
  check (
    invoice_vzhlad is null
    or invoice_vzhlad in (
      'klasicky', 'moderny', 'kompaktny',
      'ramikovy', 'minimalisticky', 'tabulkovy', 'farebny', 'pasovy'
    )
  );
