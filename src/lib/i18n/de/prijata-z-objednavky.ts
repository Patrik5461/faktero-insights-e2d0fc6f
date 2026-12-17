/* Bestellung beim Lieferanten → Eingangsrechnung → Einlagerung; Nachbestellung aus Kundenauftrag. */
export default {
  "Bez dodávateľa na skladovej karte": "Ohne Lieferant auf der Lagerkarte",
  "Cena na faktúre sa líši od objednávky pri tovare, ktorý už prišiel príjemkou: {riadky}. Sklad ostáva ocenený cenou z objednávky — pohyby sa nedajú meniť, rozdiel treba riešiť precenením.":
    "Der Rechnungspreis weicht von der Bestellung ab bei Ware, die bereits per Wareneingang kam: {riadky}. Das Lager bleibt zum Bestellpreis bewertet — Bewegungen sind unveränderlich, die Differenz ist per Neubewertung zu lösen.",
  "Ceny sa na sklad prepočítajú kurzom faktúry.": "Die Preise werden zum Kurs der Rechnung umgerechnet.",
  "Chýba = objednané − disponibilné na sklade (bez rezervácií pre iné doklady) − už objednané u dodávateľa.":
    "Fehlt = bestellt − verfügbar im Lager (ohne Reservierungen anderer Belege) − bereits beim Lieferanten bestellt.",
  Disponibilné: "Verfügbar",
  "Doobjednanie k objednávke {cislo}": "Nachbestellung zum Auftrag {cislo}",
  "Doobjednať chýbajúci tovar": "Fehlende Ware nachbestellen",
  "Faktúra je označená ako naskladnená.": "Die Rechnung ist als eingelagert markiert.",
  "Faktúra naskladní len tovar, ktorý ešte neprišiel príjemkou z tejto objednávky — nič sa nezapočíta dvakrát.":
    "Die Rechnung lagert nur Ware ein, die noch nicht per Wareneingang aus dieser Bestellung kam — nichts wird doppelt gezählt.",
  "Koncept bez čísla": "Entwurf ohne Nummer",
  "Na faktúre": "Auf der Rechnung",
  "Naskladnenie tovaru": "Wareneinlagerung",
  "Naskladniť tovar": "Ware einlagern",
  "Naskladní sa": "Wird eingelagert",
  "Návrh objednávok u dodávateľov na tovar, ktorý na túto objednávku chýba":
    "Bestellvorschlag bei Lieferanten für Ware, die für diesen Auftrag fehlt",
  "Objednávku sa nepodarilo celú aktualizovať: {chyby}": "Die Bestellung konnte nicht vollständig aktualisiert werden: {chyby}",
  "Pre tohto dodávateľa už nie je čo doobjednať.": "Für diesen Lieferanten gibt es nichts mehr nachzubestellen.",
  "Prijať aj nad objednané": "Auch über die Bestellmenge annehmen",
  "Prijímate viac, než zostáva z objednávky: {riadky}. Naskladní sa celé zadané množstvo.":
    "Sie nehmen mehr an, als aus der Bestellung offen ist: {riadky}. Die gesamte eingegebene Menge wird eingelagert.",
  "Príjem vytvorí skladový pohyb s cenou z objednávky, takže sa premietne do váženej nákupnej ceny zásoby. Keď dodávateľ poslal viac, než zostáva, prijme sa to po potvrdení.":
    "Der Wareneingang erzeugt eine Lagerbewegung zum Bestellpreis und fließt so in den gewichteten Einkaufspreis ein. Hat der Lieferant mehr geliefert als offen, wird es nach Bestätigung angenommen.",
  "Tovar je naskladnený — riadkov: {n}.": "Ware eingelagert — Zeilen: {n}.",
  "Tovar z faktúry je na sklade ({kedy}).": "Die Ware aus der Rechnung ist eingelagert ({kedy}).",
  "Tovar, ktorý už prišiel príjemkou z objednávky, sa druhýkrát nenaskladní — naskladní sa len zvyšok.":
    "Ware, die bereits per Wareneingang aus der Bestellung kam, wird nicht doppelt eingelagert — nur der Rest.",
  Treba: "Benötigt",
  "Už prijaté": "Bereits eingegangen",
  "Vytvoriť prijatú faktúru": "Eingangsrechnung erstellen",
  "Všetok tovar z faktúry už prišiel príjemkou z objednávky. Faktúra sa len označí ako naskladnená, nový pohyb nevznikne.":
    "Die gesamte Ware der Rechnung kam bereits per Wareneingang. Die Rechnung wird nur als eingelagert markiert, es entsteht keine neue Bewegung.",
  "Všetok tovar z objednávky je na sklade alebo už objednaný — nie je čo doobjednať.":
    "Die gesamte Ware des Auftrags ist auf Lager oder bereits bestellt — nichts nachzubestellen.",
  "Z objednávky": "Aus Bestellung",
  naskladnené: "eingelagert",
  "„{nazov}“ o {navyse} viac": "„{nazov}“ um {navyse} mehr",
  "Faktúra je v koši.": "Die Rechnung ist im Papierkorb.",
  "Samofaktúra sa naskladňuje v svojom paneli.": "Eine Gutschrift wird in ihrem eigenen Bereich eingelagert.",
  "Zálohová faktúra tovar nenaskladňuje — až vyúčtovacia.":
    "Eine Vorauszahlungsrechnung lagert keine Ware ein — erst die Schlussrechnung.",
  "Dobropis tovar nenaskladňuje.": "Eine Rechnungskorrektur lagert keine Ware ein.",
  "Faktúra je koncept — najprv doplňte číslo a dátumy a uložte ju ako prijatú.":
    "Die Rechnung ist ein Entwurf — ergänzen Sie zuerst Nummer und Daten und speichern Sie sie als eingegangen.",
  "Faktúra je zrušená.": "Die Rechnung ist storniert.",
  "Faktúra v cudzej mene nemá kurz — otvorte ju v úprave a uložte, kurz sa doplní.":
    "Die Rechnung in Fremdwährung hat keinen Kurs — öffnen Sie sie zur Bearbeitung und speichern Sie, der Kurs wird ergänzt.",
  "Tovar z tejto faktúry už je na sklade.": "Die Ware aus dieser Rechnung ist bereits eingelagert.",
  "Faktúra nemá položky so skladovou kartou.": "Die Rechnung hat keine Positionen mit Lagerkarte.",
  "Prijatú faktúru možno vytvoriť len z odoslanej objednávky.":
    "Eine Eingangsrechnung kann nur aus einer versendeten Bestellung erstellt werden.",
  "Všetko z objednávky už je na prijatých faktúrach.": "Die gesamte Bestellung ist bereits auf Eingangsrechnungen.",
};
