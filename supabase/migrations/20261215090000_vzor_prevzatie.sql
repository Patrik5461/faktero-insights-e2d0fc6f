-- Šiesty vzor faktúry s vlastným rozložením „Klasický s prevzatím“ (Tony
-- 15. 12. 2026, pdf-vzory.server.ts → vzorPrevzatie): logo v strede, QR pri
-- platobných údajoch, podpisy dodávateľa a odberateľa s vetou o prevzatí.
-- Rozšíri len zoznam povolených hodnôt; NULL a default sa nemenia.
alter table public.companies drop constraint if exists companies_invoice_vzhlad_platny;
alter table public.companies add constraint companies_invoice_vzhlad_platny
  check (
    invoice_vzhlad is null
    or invoice_vzhlad in (
      'klasicky', 'moderny', 'kompaktny',
      'ramikovy', 'minimalisticky', 'tabulkovy', 'farebny', 'pasovy',
      'prevzatie'
    )
  );
