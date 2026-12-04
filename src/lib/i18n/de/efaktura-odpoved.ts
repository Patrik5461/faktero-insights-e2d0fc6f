// FAK-689: Antwort auf eine empfangene E-Rechnung — Freigeben / Ablehnen mit Grund / Bezahlt (OdpovedEfaktury, odpoved-efaktury.ts).
export default {
  "eFaktúra od dodávateľa": "E-Rechnung vom Lieferanten",
  "Schválená": "Freigegeben",
  "Schváliť eFaktúru": "E-Rechnung freigeben",
  "Odmietnuť eFaktúru": "E-Rechnung ablehnen",
  "Označiť ako zaplatenú u dodávateľa": "Beim Lieferanten als bezahlt melden",
  "Dôvod odmietnutia": "Ablehnungsgrund",
  "Tovar/služba nebola objednaná": "Ware/Leistung wurde nicht bestellt",
  "Nesprávna suma": "Falscher Betrag",
  "Nesprávne údaje odberateľa": "Falsche Empfängerdaten",
  "Duplicitná faktúra": "Doppelte Rechnung",
  "Iný dôvod": "Anderer Grund",
  "Dôvod (povinný)": "Grund (Pflichtfeld)",
  "Doplnenie (nepovinné)": "Ergänzung (optional)",
  "Napr. faktúra má iné číslo objednávky": "Z. B. die Rechnung hat eine andere Bestellnummer",
  "Dôvod môže mať najviac {n} znakov.": "Der Grund darf höchstens {n} Zeichen haben.",
  "Dôvod môže mať najviac 500 znakov.": "Der Grund darf höchstens 500 Zeichen haben.",
  "Napíšte dôvod odmietnutia (aspoň 5 znakov) — dodávateľ ho dostane.":
    "Geben Sie einen Ablehnungsgrund ein (mindestens 5 Zeichen) — der Lieferant erhält ihn.",
  "Dodávateľ dostane odmietnutie cez sieť Peppol aj s dôvodom. Odmietnutie sa už nedá vrátiť — opravu musí poslať dodávateľ (dobropis alebo novú faktúru). Faktúra sa vo Fakteri nezaúčtuje.":
    "Der Lieferant erhält die Ablehnung samt Grund über das Peppol-Netzwerk. Die Ablehnung lässt sich nicht zurücknehmen — die Korrektur muss der Lieferant schicken (Gutschrift oder neue Rechnung). Die Rechnung wird in Faktero nicht verbucht.",
  "Schválená faktúra pôjde do účtovníctva (zaúčtovanie a export ako zvyčajne).":
    "Die freigegebene Rechnung geht in die Buchhaltung (Verbuchung und Export wie gewohnt).",
  "Poslať dodávateľovi potvrdenie cez sieť Peppol": "Dem Lieferanten eine Bestätigung über Peppol senden",
  "Po odoslaní sa odpoveď už nedá zmeniť — dodávateľovi potom nepošlete ani „Zaplatená“. Bez odoslania sa faktúra schváli len vo Fakteri.":
    "Nach dem Senden lässt sich die Antwort nicht mehr ändern — auch „Bezahlt“ können Sie dann nicht mehr senden. Ohne Senden wird die Rechnung nur in Faktero freigegeben.",
  "Dodávateľ dostane cez sieť Peppol správu, že faktúru máte zaplatenú. Odpoveď sa potom už nedá zmeniť.":
    "Der Lieferant erhält über das Peppol-Netzwerk die Nachricht, dass die Rechnung bezahlt ist. Die Antwort lässt sich danach nicht mehr ändern.",
  "Odmietnuť a poslať dodávateľovi": "Ablehnen und an Lieferanten senden",
  "Poslať dodávateľovi": "An Lieferanten senden",
  "Schváliť a poslať dodávateľovi": "Freigeben und an Lieferanten senden",
  "eFaktúra je schválená.": "Die E-Rechnung ist freigegeben.",
  "Odpoveď je vo fronte — ePošták ju dodávateľovi odošle sám.":
    "Die Antwort ist in der Warteschlange — ePošták sendet sie selbst an den Lieferanten.",
  "Odpoveď odišla dodávateľovi cez sieť Peppol.": "Die Antwort wurde über Peppol an den Lieferanten gesendet.",
  "Odpoveď sa dodávateľovi nepodarilo odoslať: {chyba}": "Die Antwort konnte nicht gesendet werden: {chyba}",
  "Odpoveď sa nepodarilo odoslať.": "Die Antwort konnte nicht gesendet werden.",
  "odoslané dodávateľovi": "an Lieferanten gesendet",
  "vo fronte — ePošták ju odošle sám": "in der Warteschlange — ePošták sendet sie selbst",
  "neodoslané — chyba": "nicht gesendet — Fehler",
  "len vo Fakteri (dodávateľovi neodoslané)": "nur in Faktero (nicht an Lieferanten gesendet)",
  "Faktúru môžete schváliť alebo odmietnuť. Odmietnutie s dôvodom dostane dodávateľ cez sieť Peppol.":
    "Sie können die Rechnung freigeben oder ablehnen. Eine Ablehnung mit Grund erhält der Lieferant über das Peppol-Netzwerk.",
  "Firma má zapnuté schvaľovanie prijatých eFaktúr — kým ju neschválite, nezaúčtuje sa (ani automaticky).":
    "Für empfangene E-Rechnungen ist die Freigabe eingeschaltet — bis zur Freigabe wird sie nicht verbucht (auch nicht automatisch).",
  "Prijaté eFaktúry najprv schváliť": "Empfangene E-Rechnungen zuerst freigeben",
  "Zaevidovaná eFaktúra sa nezaúčtuje (ani automaticky), kým ju niekto neschváli. Odmietnutú vrátite dodávateľovi cez sieť Peppol aj s dôvodom.":
    "Eine erfasste E-Rechnung wird nicht verbucht (auch nicht automatisch), bis sie jemand freigibt. Abgelehnte schicken Sie samt Grund über Peppol an den Lieferanten zurück.",
  "Faktúra je už zaúčtovaná alebo odovzdaná do Pohody — odmietnuť ju už nejde. Požiadajte dodávateľa o dobropis.":
    "Die Rechnung ist bereits verbucht oder an Pohoda übergeben — ablehnen ist nicht mehr möglich. Bitten Sie den Lieferanten um eine Gutschrift.",
  "Ako zaplatenú môžete dodávateľovi oznámiť len faktúru, ktorá je u vás uhradená.":
    "Als bezahlt melden können Sie nur eine Rechnung, die bei Ihnen beglichen ist.",
  "eFaktúra čaká na schválenie — najprv ju schváľte": "E-Rechnung wartet auf Freigabe — geben Sie sie zuerst frei",
  "eFaktúra je odmietnutá dodávateľovi — nezaúčtuje sa, čakajte na dobropis":
    "E-Rechnung wurde gegenüber dem Lieferanten abgelehnt — sie wird nicht verbucht, warten Sie auf die Gutschrift",
  "eFaktúra je odmietnutá dodávateľovi — neplatí sa": "E-Rechnung wurde abgelehnt — sie wird nicht bezahlt",
  "eFaktúra je odmietnutá dodávateľovi — do výkazu sa nezapočíta. Keď príde dobropis k tejto faktúre, nezapočítajte ani ten.":
    "E-Rechnung wurde abgelehnt — sie fließt nicht in die Meldung ein. Kommt eine Gutschrift zu dieser Rechnung, rechnen Sie auch diese nicht ein.",
  "eFaktúra čaká na schválenie — {dodavatel}, {cislo}": "E-Rechnung wartet auf Freigabe — {dodavatel}, {cislo}",
  "Schváľte ju alebo odmietnite — kým ju neschválite, nezaúčtuje sa.":
    "Geben Sie sie frei oder lehnen Sie sie ab — bis zur Freigabe wird sie nicht verbucht.",
  "eFaktúry čakajú na schválenie ({n})": "E-Rechnungen warten auf Freigabe ({n})",
  "Schváľte ich alebo odmietnite — kým ich neschválite, nezaúčtujú sa.":
    "Geben Sie sie frei oder lehnen Sie sie ab — bis zur Freigabe werden sie nicht verbucht.",
  "Schválenie eFaktúry": "Freigabe der E-Rechnung",
  "neznámy dodávateľ": "unbekannter Lieferant",
  "Testovacia firma — odpoveď dodávateľovi sa neodoslala (náhľad).":
    "Testfirma — die Antwort an den Lieferanten wurde nicht gesendet (Vorschau).",
  "Odpoveď dodávateľovi sa dá poslať len na eFaktúru prijatú cez Peppol.":
    "Eine Antwort an den Lieferanten ist nur bei einer über Peppol empfangenen E-Rechnung möglich.",
  "Firma nie je spárovaná s ePoštákom — odpoveď dodávateľovi sa nedá poslať.":
    "Die Firma ist nicht mit ePošták verbunden — die Antwort kann nicht gesendet werden.",
  "Prijatá eFaktúra sa nenašla.": "Die empfangene E-Rechnung wurde nicht gefunden.",
  "Pri tejto eFaktúre chýba označenie dokladu u ePoštáka — odpoveď sa nedá poslať.":
    "Bei dieser E-Rechnung fehlt die Kennung bei ePošták — die Antwort kann nicht gesendet werden.",
  "ePošták túto eFaktúru už nemá v zozname prijatých — odpoveď sa nedá poslať.":
    "ePošták führt diese E-Rechnung nicht mehr unter den empfangenen — die Antwort kann nicht gesendet werden.",
  "Dodávateľovi už odišlo odmietnutie — sieť Peppol ďalšiu zmenu nedovolí.":
    "Die Ablehnung wurde bereits gesendet — das Peppol-Netzwerk erlaubt keine weitere Änderung.",
  "Dodávateľovi už odišla odpoveď „Zaplatená“ — sieť Peppol ďalšiu zmenu nedovolí.":
    "Die Antwort „Bezahlt“ wurde bereits gesendet — das Peppol-Netzwerk erlaubt keine weitere Änderung.",
  "Dodávateľovi už odišlo schválenie — sieť Peppol ďalšiu zmenu nedovolí.":
    "Die Freigabe wurde bereits gesendet — das Peppol-Netzwerk erlaubt keine weitere Änderung.",
  // Pomoc → eFaktúra, sekcia „Schválenie a odmietnutie“.
  "Schválenie a odmietnutie prijatej eFaktúry":
    "Freigabe und Ablehnung empfangener E-Rechnungen",
  "Prijatú eFaktúru najprv skontrolujete. <0>Schválenú</0> Faktero pošle do účtovníctva, <1>odmietnutú</1> vráti dodávateľovi cez sieť Peppol aj s dôvodom (obchodná odpoveď Invoice Response). Tlačidlá <2>Schváliť</2> a <3>Odmietnuť</3> sú v detaile prijatej faktúry v paneli „eFaktúra od dodávateľa“ a pri eFaktúre, ktorú ste ešte nezaevidovali, aj v zozname <4>Prijaté eFaktúry</4>.":
    "Eine empfangene E-Rechnung prüfen Sie zuerst. Eine <0>freigegebene</0> schickt Faktero in die Buchhaltung, eine <1>abgelehnte</1> geht samt Grund über das Peppol-Netzwerk an den Lieferanten zurück (Geschäftsantwort Invoice Response). Die Schaltflächen <2>Freigeben</2> und <3>Ablehnen</3> finden Sie im Detail der Eingangsrechnung im Bereich „E-Rechnung vom Lieferanten“ und bei noch nicht erfassten E-Rechnungen auch in der Liste <4>Empfangene E-Rechnungen</4>.",
  "<0>Odmietnuť</0> — vyberiete dôvod (tovar alebo služba nebola objednaná, nesprávna suma, nesprávne údaje odberateľa, duplicitná faktúra) alebo napíšete vlastný. Dodávateľ ho dostane cez Peppol. Odmietnutá faktúra sa nezaúčtuje (ani automaticky), nepôjde do Pohody, do príkazu na úhradu ani do výkazov DPH. Opravu musí poslať dodávateľ — dobropis alebo novú faktúru.":
    "<0>Ablehnen</0> — Sie wählen einen Grund (Ware oder Leistung nicht bestellt, falscher Betrag, falsche Empfängerdaten, doppelte Rechnung) oder schreiben einen eigenen. Der Lieferant erhält ihn über Peppol. Eine abgelehnte Rechnung wird nicht verbucht (auch nicht automatisch) und geht weder an Pohoda noch in den Zahlungsauftrag oder in die USt-Meldungen. Die Korrektur muss der Lieferant schicken — eine Gutschrift oder eine neue Rechnung.",
  "<0>Schváliť</0> — faktúra ide do účtovníctva ako zvyčajne. Potvrdenie dodávateľovi cez Peppol je voliteľné; bez neho sa faktúra schváli len vo Fakteri.":
    "<0>Freigeben</0> — die Rechnung geht wie gewohnt in die Buchhaltung. Eine Bestätigung an den Lieferanten über Peppol ist optional; ohne sie wird die Rechnung nur in Faktero freigegeben.",
  "<0>Označiť ako zaplatenú u dodávateľa</0> — pri uhradenej faktúre pošle dodávateľovi správu, že je zaplatená.":
    "<0>Beim Lieferanten als bezahlt melden</0> — schickt dem Lieferanten bei einer beglichenen Rechnung die Nachricht, dass sie bezahlt ist.",
  "Odpoveď, ktorá už dodávateľovi odišla, sa nedá zmeniť — sieť Peppol to nedovolí. Zaúčtovanú alebo do Pohody odovzdanú faktúru už odmietnuť nejde; vtedy požiadajte dodávateľa o dobropis. Pri odpovedi vidíte, kedy odišla a či je doručená, vo fronte, alebo sa ju nepodarilo odoslať (vtedy ju pošlete znova tlačidlom Skúsiť znova).":
    "Eine bereits gesendete Antwort lässt sich nicht ändern — das Peppol-Netzwerk erlaubt es nicht. Eine verbuchte oder an Pohoda übergebene Rechnung kann nicht mehr abgelehnt werden; bitten Sie dann den Lieferanten um eine Gutschrift. Bei der Antwort sehen Sie, wann sie gesendet wurde und ob sie zugestellt ist, in der Warteschlange steht oder nicht gesendet werden konnte (dann senden Sie sie mit „Erneut versuchen“ noch einmal).",
  "<0>Prijaté eFaktúry najprv schváliť</0> si zapnete v <1>eFaktúra → Prehľad → Príjem eFaktúr</1>. Každá novo zaevidovaná eFaktúra potom čaká na schválenie: v zozname prijatých faktúr má štítok „Čaká na schválenie“, ukáže sa v zvončeku a nezaúčtuje sa, kým ju niekto neschváli. Schvaľovať a odmietať môže každý, kto smie upravovať doklady.":
    "<0>Empfangene E-Rechnungen zuerst freigeben</0> schalten Sie unter <1>E-Rechnung → Übersicht → Empfang von E-Rechnungen</1> ein. Jede neu erfasste E-Rechnung wartet dann auf Freigabe: In der Liste der Eingangsrechnungen trägt sie das Etikett „Wartet auf Freigabe“, erscheint in der Glocke und wird nicht verbucht, bis sie jemand freigibt. Freigeben und ablehnen darf jeder, der Belege bearbeiten darf.",
};
