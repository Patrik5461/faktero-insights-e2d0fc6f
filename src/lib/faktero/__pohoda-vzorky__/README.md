# Zlaté vzorky exportov do POHODY

Zlaté vzorky overené importom do skutočnej POHODY (15.–16. 11. 2026).

Každý súbor je presný výstup generátora pre jeden prípad z
`src/lib/faktero/pohoda-zlate-vzorky.test.ts` (XML pre POHODU a súbory
konektora). Test porovnáva výstup bajt po bajte a každé XML overí aj proti
schéme Stormware (`e2e/schemy/pohoda/data.xsd`).

**Zmena vzorky = zmena toho, čo ide do Pohody:** najprv over importom do kópie
PALIERY, potom `npx vitest run src/lib/faktero/pohoda-zlate-vzorky.test.ts -u`.

Súbory ručne neupravuj. Nová vzorka vznikne pridaním prípadu do testu a
behom s `-u`; v commite má byť vidieť, čo sa v XML zmenilo.

## Objednávky (`objednavka-*.xml`) — zatiaľ NEOVERENÉ importom

Vzorky prijatých a vydaných objednávok (`ord:order`) z
`src/lib/faktero/export-pohoda-objednavky.test.ts` (17. 12. 2026) sú overené
len proti schéme Stormware (`order.xsd` aj celý `data.xsd`), nie importom do
skutočnej POHODY. Pred prvým ostrým použitím ich naimportuj do kópie účtovnej
jednotky; po úprave generátora `npx vitest run src/lib/faktero/export-pohoda-objednavky.test.ts -u`.
