// Oprava vystavenej faktúry — posun splatnosti, VS pri zmene čísla, prehľad zmien pred uložením.
export default {
  "Dátum vystavenia je po splatnosti — takto sa faktúra uložiť nedá.":
    "Das Rechnungsdatum liegt nach der Fälligkeit — so kann die Rechnung nicht gespeichert werden.",
  "Splatnosť ostáva {stara}. Posunúť o rovnakú lehotu na {nova}?":
    "Die Fälligkeit bleibt der {stara}. Um dieselbe Frist auf den {nova} verschieben?",
  "Posunúť na {datum}": "Auf {datum} verschieben",
  "Číslo sa mení z {stare} na {nove}. Odberateľ mohol starý doklad dostať, tak mu pošlite nové PDF.":
    "Die Nummer ändert sich von {stare} auf {nove}. Der Kunde hat den alten Beleg möglicherweise erhalten — senden Sie ihm das neue PDF.",
  "Zmeniť aj VS na {nove}?": "Auch den Verwendungszweck (VS) auf {nove} ändern?",
  "Nezaškrtnuté = variabilný symbol ostáva {vs}.": "Nicht angehakt = der Verwendungszweck (VS) bleibt {vs}.",
  "Variabilný symbol je prázdny — pri uložení sa doplní z čísla faktúry: {vs}.":
    "Der Verwendungszweck (VS) ist leer — beim Speichern wird er aus der Rechnungsnummer ergänzt: {vs}.",
  "Dátum vystavenia {vystavenia} je po splatnosti {splatnost}. Posuňte splatnosť alebo ju zmeňte ručne.":
    "Das Rechnungsdatum {vystavenia} liegt nach der Fälligkeit {splatnost}. Verschieben Sie die Fälligkeit oder ändern Sie sie manuell.",
  "Späť k úprave": "Zurück zur Bearbeitung",
  "Splatnosť sa posunula, ale faktúra ostala označená ako predĺžená.":
    "Die Fälligkeit wurde verschoben, die Rechnung ist aber weiterhin als verlängert markiert.",
  "Číslo faktúry: {stary} → {novy}": "Rechnungsnummer: {stary} → {novy}",
  "Dátum dodania: {stary} → {novy}": "Lieferdatum: {stary} → {novy}",
  "Dátum daňovej povinnosti: {stary} → {novy}": "Datum der Steuerpflicht: {stary} → {novy}",
  "Splatnosť: {stara} → {nova}": "Fälligkeit: {stara} → {nova}",
  "Variabilný symbol: {stary} → {novy}": "Verwendungszweck (VS): {stary} → {novy}",
  "Odberateľ: {stary} → {novy}": "Kunde: {stary} → {novy}",
  "Opravia sa údaje odberateľa {nazov} (adresa, kontakt).": "Die Angaben des Kunden {nazov} werden korrigiert (Adresse, Kontakt).",
  "Mena: {stara} → {nova}": "Währung: {stara} → {nova}",
  "Spolu s DPH: {stara} → {nova}": "Gesamt inkl. USt.: {stara} → {nova}",
  "DPH: {stara} → {nova}": "USt.: {stara} → {nova}",
  "Kurz {mena} sa načíta nanovo a prepočítajú sa sumy v {domaca}.":
    "Der Kurs für {mena} wird neu geladen und die Beträge in {domaca} werden neu berechnet.",
  "Sumy v {domaca} sa prepočítajú pôvodným kurzom.": "Die Beträge in {domaca} werden mit dem ursprünglichen Kurs neu berechnet.",
  "PDF faktúry sa vytvorí znova — odberateľovi pošlite nové.": "Das PDF der Rechnung wird neu erstellt — senden Sie dem Kunden das neue.",
  "Automatické členenie DPH, KV a predkontácia sa prepočítajú (ručne zadané ostanú).":
    "Automatische USt.-Gliederung, Kontrollmeldung und Vorkontierung werden neu berechnet (manuell eingegebene bleiben).",
  "Faktúra už odišla ako eFaktúra — u odberateľa ostane pôvodná verzia, oprava sa k nemu sama nedostane.":
    "Die Rechnung wurde bereits als E-Rechnung versendet — beim Kunden bleibt die ursprüngliche Fassung, die Korrektur erreicht ihn nicht automatisch.",
  "Uložiť zmeny faktúry {cislo}?": "Änderungen der Rechnung {cislo} speichern?",
  "Mení sa:": "Es ändert sich:",
  "Pri uložení sa tiež:": "Beim Speichern außerdem:",
  "Kurz {mena} sa prepočíta k novému dňu dodania {den} (kurz ECB/ČNB) a s ním aj sumy v {domaca}.":
    "Der Kurs für {mena} wird zum neuen Lieferdatum {den} neu berechnet (EZB/ČNB-Kurs), ebenso die Beträge in {domaca}.",
  "Skontrolujte kurz {mena} k novému dňu dodania {den} — sumy v {domaca} sa prepočítajú.":
    "Prüfen Sie den Kurs für {mena} zum neuen Lieferdatum {den} — die Beträge in {domaca} werden neu berechnet.",
  "Zmeňte splatnosť alebo dátum vystavenia.":
    "Ändern Sie die Fälligkeit oder das Rechnungsdatum.",
  "Upraviť splatnosť":
    "Fälligkeit bearbeiten",
};
