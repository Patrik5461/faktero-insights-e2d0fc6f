// Viac e-mailov pri odberateľovi — DalsieEmaily.tsx, KontaktyStranka, NewCustomerModal, okno odoslania faktúry.
export default {
  "Ďalšie e-maily": "Weitere E-Mail-Adressen",
  "Ďalší e-mail {n}": "Weitere E-Mail-Adresse {n}",
  "Poznámka k e-mailu {n}": "Notiz zur E-Mail-Adresse {n}",
  "Poznámka, napr. účtovníctvo": "Notiz, z. B. Buchhaltung",
  "Odobrať e-mail": "E-Mail-Adresse entfernen",
  "Uviesť na faktúre": "Auf der Rechnung angeben",
  "Pridať e-mail": "E-Mail-Adresse hinzufügen",
  "Faktúra e-mailom ide na hlavný aj všetky ďalšie adresy. Na faktúre sú len tie s „Uviesť na faktúre“.":
    "Rechnungen per E-Mail gehen an die Haupt- und alle weiteren Adressen. Auf der Rechnung stehen nur die mit „Auf der Rechnung angeben“.",
  "Neplatná e-mailová adresa.": "Ungültige E-Mail-Adresse.",
  "Neplatná e-mailová adresa: {adresa}": "Ungültige E-Mail-Adresse: {adresa}",
  "Táto adresa je už v zozname.": "Diese Adresse ist bereits in der Liste.",
  "To je hlavný e-mail — netreba ho pridávať znova.":
    "Das ist die Haupt-E-Mail-Adresse — sie muss nicht erneut hinzugefügt werden.",
  "Poznámka je príliš dlhá (najviac 100 znakov).": "Die Notiz ist zu lang (höchstens 100 Zeichen).",
  "Najviac {n} adresátov v jednom e-maile.": "Höchstens {n} Empfänger in einer E-Mail.",
  "Odobrať adresáta {adresa}": "Empfänger {adresa} entfernen",
  "Odobrať": "Entfernen",
  "Pridať adresáta": "Empfänger hinzufügen",
  "+ ďalšia adresa": "+ weitere Adresse",
  "Opravte ďalšie e-maily — niektorá adresa nie je platná.":
    "Korrigieren Sie die weiteren E-Mail-Adressen — eine Adresse ist ungültig.",
  "Príjemcovia": "Empfänger",
  "Bez recipient_email ide faktúra na e-mail odberateľa z faktúry a všetky jeho ďalšie e-maily z adresára (dalsie_emaily). Viac adresátov naraz pošlete v poli \"recipient_emails\" (najviac 20); odpoveď ich vráti v recipients.":
    "Ohne recipient_email geht die Rechnung an die E-Mail-Adresse des Kunden auf der Rechnung und an alle seine weiteren E-Mail-Adressen aus dem Adressbuch (dalsie_emaily). Mehrere Empfänger senden Sie im Feld \"recipient_emails\" (höchstens 20); die Antwort gibt sie in recipients zurück.",
  "Ďalšie e-maily kontaktu sú v poli dalsie_emaily: [{ \"email\", \"poznamka\", \"na_fakture\" }] (najviac 20) — faktúra e-mailom ide aj na ne, na_fakture: true ich uvedie na faktúre. Pole email s viacerými adresami oddelenými „;“ alebo „,“ sa rozdelí: prvá je hlavná, ostatné idú do dalsie_emaily. To isté pole berie POST /customers aj PUT /customers/{id}.":
    "Weitere E-Mail-Adressen des Kontakts stehen im Feld dalsie_emaily: [{ \"email\", \"poznamka\", \"na_fakture\" }] (höchstens 20) — Rechnungen per E-Mail gehen auch an sie, na_fakture: true druckt sie auf die Rechnung. Ein Feld email mit mehreren durch „;“ oder „,“ getrennten Adressen wird aufgeteilt: die erste ist die Hauptadresse, die übrigen kommen in dalsie_emaily. Dasselbe Feld akzeptieren POST /customers und PUT /customers/{id}.",
};
