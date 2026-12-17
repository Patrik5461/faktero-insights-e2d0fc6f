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
