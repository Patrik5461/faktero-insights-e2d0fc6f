// Dátum vystavenia pred prvým odoslaním faktúry (okno, hromadné odoslanie, API, manuál).
export default {
  "Dátum vystavenia nie je dnešný": "Datum vystavení není dnešní",
  "Dátum vystavenia je {datum}. Faktúra sa odosiela dnes — dátum vystavenia by mal byť aktuálny.":
    "Datum vystavení je {datum}. Faktura se odesílá dnes — datum vystavení by mělo být aktuální.",
  "Dátum vystavenia: {stary} → {novy}": "Datum vystavení: {stary} → {novy}",
  "Splatnosť: {stara} → {nova} (lehota ostáva rovnaká)":
    "Splatnost: {stara} → {nova} (lhůta zůstává stejná)",
  "Dátum dodania ostáva {datum}.": "Datum zdanitelného plnění zůstává {datum}.",
  "Faktúra sa presunie do iného roka. Číslo {cislo} ostáva pôvodné.":
    "Faktura se přesune do jiného roku. Číslo {cislo} zůstává původní.",
  "Faktúra sa presunie do iného mesiaca. Číslo {cislo} ostáva pôvodné.":
    "Faktura se přesune do jiného měsíce. Číslo {cislo} zůstává původní.",
  "Obdobie je uzamknuté uzávierkou do {datum}, dátum vystavenia sa už zmeniť nedá.":
    "Období je uzamčeno uzávěrkou do {datum}, datum vystavení už nelze změnit.",
  "Faktúra je už vyvezená do účtovníctva — zmena dátumu by v účtovníctve nesedela.":
    "Faktura je už exportována do účetnictví — změna data by v účetnictví neseděla.",
  "Dátum vystavenia sa zmeniť nedá.": "Datum vystavení nelze změnit.",
  "Faktúru môžete odoslať len s pôvodným dátumom {datum}.":
    "Fakturu můžete odeslat jen s původním datem {datum}.",
  "Mením dátum…": "Měním datum…",
  "Zmeniť dátum vystavenia na dnes a odoslať": "Změnit datum vystavení na dnes a odeslat",
  "Odoslať s dátumom {datum}": "Odeslat s datem {datum}",
  "Dátum sa nepodarilo zmeniť.": "Datum se nepodařilo změnit.",
  "Faktúru sa nepodarilo zmeniť — skontrolujte oprávnenie alebo ju otvorte znova.":
    "Fakturu se nepodařilo změnit — zkontrolujte oprávnění nebo ji otevřete znovu.",
  "Dátum vystavenia je zmenený na dnes.": "Datum vystavení je změněno na dnešek.",
  "Faktúry so starším dátumom vystavenia: {n}. Faktúra sa odosiela dnes — dátum vystavenia by mal byť aktuálny.":
    "Faktury se starším datem vystavení: {n}. Faktura se odesílá dnes — datum vystavení by mělo být aktuální.",
  "Dátum vystavenia sa zmení na dnes pri {n} z nich, splatnosť sa posunie o rovnaký počet dní a dátum dodania ostáva.":
    "U {n} z nich se datum vystavení změní na dnes, splatnost se posune o stejný počet dní a datum zdanitelného plnění zůstává.",
  "Faktúry, ktorým sa dátum zmeniť nedá (uzamknuté obdobie alebo export do účtovníctva): {n}. Hromadne sa neodošlú — pošlite ich jednotlivo z detailu faktúry.":
    "Faktury, u kterých datum nelze změnit (uzamčené období nebo export do účetnictví): {n}. Hromadně se neodešlou — pošlete je jednotlivě z detailu faktury.",
  "Odoslať ostatné": "Odeslat ostatní",
  'Pri prvom odoslaní musí byť dátum vystavenia dnešný. Faktúru so starším dátumom API odmietne odpoveďou 409 s kódom issue_date_in_past (v details je issue_date, today, new_due_date a can_update). Pošlite požiadavku znova s "update_issue_date": true — dátum vystavenia sa zmení na dnes, splatnosť sa posunie o rovnaký počet dní a dátum dodania ostáva. Faktúru s pôvodným dátumom (napr. za minulý mesiac) odošle "keep_issue_date": true — pri can_update: false (uzamknuté obdobie alebo export do účtovníctva) je to jediná možnosť. Upomienky a opätovné odoslanie sa nekontrolujú.':
    'Při prvním odeslání musí být datum vystavení dnešní. Fakturu se starším datem API odmítne odpovědí 409 s kódem issue_date_in_past (v details je issue_date, today, new_due_date a can_update). Pošlete požadavek znovu s "update_issue_date": true — datum vystavení se změní na dnes, splatnost se posune o stejný počet dní a datum zdanitelného plnění zůstává. Fakturu s původním datem (např. za minulý měsíc) odešle "keep_issue_date": true — při can_update: false (uzamčené období nebo export do účetnictví) je to jediná možnost. Upomínky a opakované odeslání se nekontrolují.',
  "Pri <0>prvom odoslaní</0> faktúry so starším dátumom vystavenia (e-mailom aj eFaktúrou) Faktero upozorní a ponúkne <1>Zmeniť dátum vystavenia na dnes a odoslať</1> — splatnosť sa posunie o rovnaký počet dní, dátum dodania aj číslo faktúry ostávajú. Keď faktúru vystavujete zámerne so starším dátumom (napríklad za minulý mesiac), zvoľte <2>Odoslať s dátumom</2> a odíde s pôvodným dátumom. Faktúra z uzamknutého obdobia alebo už vyvezená do účtovníctva sa dá odoslať len s pôvodným dátumom.":
    "Při <0>prvním odeslání</0> faktury se starším datem vystavení (e-mailem i e-fakturou) Faktero upozorní a nabídne <1>Změnit datum vystavení na dnes a odeslat</1> — splatnost se posune o stejný počet dní, datum zdanitelného plnění i číslo faktury zůstávají. Když fakturu vystavujete záměrně se starším datem (například za minulý měsíc), zvolte <2>Odeslat s datem</2> a odejde s původním datem. Fakturu z uzamčeného období nebo už exportovanou do účetnictví lze odeslat jen s původním datem.",
  "Ak faktúru vystavujete zámerne so starším dátumom (napríklad za minulý mesiac), odošlite ju s dátumom {datum}.":
    "Pokud fakturu vystavujete záměrně se starším datem (například za minulý měsíc), odešlete ji s datem {datum}.",
  "Faktúry, ktorým sa dátum zmeniť nedá (uzamknuté obdobie alebo export do účtovníctva): {n}. Odošlú sa s pôvodným dátumom.":
    "Faktury, u kterých datum nelze změnit (uzamčené období nebo export do účetnictví): {n}. Odešlou se s původním datem.",
  "Ponechať pôvodné dátumy":
    "Ponechat původní data",
  "Odoslať {n} faktúr s pôvodným dátumom vystavenia? Napríklad faktúry za minulý mesiac.":
    "Odeslat {n} faktur s původním datem vystavení? Například faktury za minulý měsíc.",
  "Odoslať s pôvodnými dátumami":
    "Odeslat s původními daty",
};
