# Schválené správanie — chránené pred zmenou

Patrik 17. 12. 2026: „vždy keď niečo opravíš a sú s tým spokojní, tak to
ochráň pred zmenou a pred pokazením.“

Každá oprava, ktorú Patrik (alebo účtovníčky so súhlasom Patrika) potvrdili
ako hotovú a správnu, dostane tu test `<tema>.schvalene.test.ts`, ktorý
presne opisuje dohodnuté správanie. Test beží s ostatnými (`npx vitest run
--dir src`) a pred každým nasadením.

Pravidlá:
- Tieto testy sa **nikdy nemenia ani nemažú bez výslovného súhlasu Patrika**
  (Claude Code má na to hook, ktorý si pri úprave súboru v `src/schvalene/`
  vyžiada potvrdenie).
- Keď schválený test spadne, chyba je v novej zmene, nie v teste — zmena sa
  opraví alebo sa nenasadí.
- Ak sa má schválené správanie zmeniť (nová požiadavka), najprv to musí
  odsúhlasiť Patrik; potom sa upraví test aj zápis v zozname nižšie.

## Zoznam

| Test | Čo chráni | Kto a kedy schválil |
|---|---|---|
| `po-predplatnom-odoslanie.schvalene.test.ts` | Po skončení predplatného sa dá zapisovať a sťahovať, odosielať nie (e-mail, eFaktúra, upomienky, schválenie, odovzdanie, verejný odkaz); stráž `faktero_can_write` druh 'vystup' a `assertOdoslaniePovolene` na všetkých cestách odosielania; appka v žiadnom jazyku nespomína predplatné | Patrik, 19. 12. 2026 |
| `uctovnik-mimo-limitu.schvalene.test.ts` | Účtovník sa nepočíta do limitu používateľov tarify (spúšťač, `faktero_can_write`, prehľad predplatného); spúšťač číta rolu cez `to_jsonb`, nie `NEW.role` | Patrik, 19. 12. 2026 |
| `banka-cudzi-iban.schvalene.test.ts` | Účet, ktorého IBAN už má iná firma, sa pri pripojení/obnove súhlasu banky do firmy nepridá (`ibanMaInaFirma`, `upsertBankAccounts`) | Patrik, 19. 12. 2026 |
| `tb-protistrana-platitel.schvalene.test.ts` | Tatra banka: protistrana a protiúčet príchodzej platby = platiteľ (debtor), odchodzej = príjemca (creditor) | Patrik, 19. 12. 2026 |
| `doklado-duplicitny-subor.schvalene.test.ts` | Prenos z Doklada neprenesie súbor, ktorý už vo firme je (odtlačok SHA-256 v Nespracovaných, prijatých, Bločkoch, Ostatných aj v koši); prenesený doklad si odtlačok uloží | Patrik, 19. 12. 2026 |
| `doklado-mena-z-dokladu.schvalene.test.ts` | Prenos z Doklada: pri inej mene platí mena a suma z dokladu, keď je suma prepočítaná (≥ 10×) alebo tá istá s menou EUR; iné rozdiely a iné zdroje sa nemenia | Patrik, 19. 12. 2026 |
| `pohoda-bez-systemovych-viet.schvalene.test.ts` | Do Pohody nejde „Prenesené z Doklada.“ (ani Poznámka, Text, intNote) ani „Prišlo e-mailom…“ do Poznámky a Textu — tá ide len do internej poznámky | Patrik, 19. 12. 2026 |
| `blocky-xml-a-nahlad.schvalene.test.ts` | Bločky: „XML pre Pohodu“ predvolene označí odovzdanie (pri období/výbere; bez nich nie); detail bločku v kompaktnom rozložení otvorí sken vždy viditeľný | Patrik, 19. 12. 2026 (Jarmila) |
