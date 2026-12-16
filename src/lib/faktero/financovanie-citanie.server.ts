/**
 * Vyčítanie zmluvy o leasingu, úvere alebo kontokorente z nahratého dokumentu.
 *
 * Zmluva a splátkový kalendár chodia ako PDF od banky. Čítať sa dá oboje:
 * hlavička (financovaná suma, úrok, počet splátok…) aj samotné riadky
 * kalendára. **Riadky sú dôležitejšie než hlavička** — keď ich dokument má,
 * berú sa tak, ako sú, a nič sa neprepočítava. Vlastný výpočet sa od predpisu
 * banky vždy o pár centov líši (iné zaokrúhľovanie, iný počet dní v mesiaci) a
 * v účtovníctve by ten rozdiel visel navždy.
 *
 * Upratovanie odpovede je v čistom module `financovanie-citanie.ts`. Tu ostáva
 * len zadanie pre model a volanie.
 */
import { odpovedNaJson } from "./json-odpoved";
import {
  jePouzitelna,
  neuplnaTabulka,
  normalizujOdpoved,
  zlucSuroveRiadky,
  type PrecitanaZmluva,
} from "./financovanie-citanie";

export type { PrecitanaSplatka, PrecitanaZmluva } from "./financovanie-citanie";

const PROMPT = `Si asistent pre slovenské a české zmluvy o leasingu, o úvere a o kontokorentnom úvere. Z dokumentu prečítaj údaje o financovaní.
Dokument môže byť samotná zmluva, samotný splátkový kalendár, alebo oboje spolu — pozbieraj, čo tam je.

Najprv urči druh (kind):
- "leasing" — leasingová zmluva (finančný alebo operatívny leasing).
- "uver" — úver alebo pôžička so splátkovým kalendárom: požičaná suma sa spláca pravidelnými splátkami.
- "kontokorent" — kontokorentný úver, povolené prečerpanie (debet) bežného účtu, úverový rámec k bežnému účtu, revolvingový úver k účtu, české „kontokorentní úvěr". Nemá splátkový kalendár ani pevné splátky: firma čerpá do výšky limitu na účte a banka strhne úrok z vyčerpanej sumy.
Kontokorent spoznáš podľa toho, že zmluva hovorí o limite/rámci na konkrétnom bežnom účte a nie o splátkach.
product_name = názov produktu tak, ako je v zmluve (napr. "Kontokorentný úver", "Podnikateľský úver", "Finančný leasing").

Veriteľ (provider_*) = leasingová spoločnosť, banka alebo iný poskytovateľ financovania — strana, ktorá peniaze požičiava a ktorej sa splátky platia.
NIKDY nie nájomca, dlžník, klient ani ručiteľ (to je firma používateľa, tú nevracaj).
- provider_name = obchodné meno veriteľa presne podľa zmluvy (napr. "ČSOB Leasing, a.s.").
- provider_ico = IČO veriteľa, provider_dic = DIČ veriteľa, provider_ic_dph = IČ DPH veriteľa (napr. "SK2020264818"; české DIČ "CZ12345678" daj do provider_dic aj provider_ic_dph).
- provider_street = ulica a číslo, provider_city = obec, provider_zip = PSČ, provider_country = kód krajiny ("SK", "CZ"…) sídla veriteľa.
- Údaje veriteľa bývajú v hlavičke zmluvy pri označení „Prenajímateľ“, „Poskytovateľ“, „Veriteľ“, „Banka“, „Leasingová spoločnosť“, alebo v pätičke dokumentu. Ak ich v dokumente nie je, daj null.

Pravidlá:
- Dátumy vracaj vo formáte YYYY-MM-DD.
- Sumy vracaj ako číslo bez meny a bez medzier ("1 234,56" → 1234.56).
- "istina" = principal_part, "úrok" = interest_part, "zostatok istiny"/"nesplatená istina" = remaining_principal.
- amount je celková splátka za daný riadok tak, ako ju klient platí (stĺpec Spolu / Celkom / Splátka).
- Ak splátka obsahuje DPH, daj ju do vat_amount; inak 0.
- Ak splátka obsahuje poistenie (havarijné, PZP, poistenie schopnosti splácať), daj jeho sumu do insurance_part; inak 0. Poistenie nepripočítavaj k istine ani k úroku.
- Ostatné časti splátky (poplatok za správu a pod.) nikam nerozpisuj — ostanú v rozdiele medzi amount a súčtom častí.
- principal = financovaná suma (istina po odpočítaní akontácie), NIE obstarávacia cena.
- down_payment = akontácia / prvá zvýšená splátka, residual_value = zostatková cena splatná na konci.
- interest_from = deň čerpania / poskytnutia úveru, teda odkedy banka počíta úrok.
- first_due_date = splatnosť prvej splátky z kalendára.
- term_months = počet riadkov splátkového kalendára.
- Splátkový kalendár prepíš CELÝ, riadok po riadku, aj keď má 72 riadkov na viacerých stranách. Neskracuj ho a nedopĺňaj riadky, ktoré v dokumente nie sú.
- Splátkový kalendár je aj tabuľka „Prehľad splátok“ v prílohe úverovej zmluvy (stĺpce poradie, splátka k úhrade, istina, úrok, nesplatné úroky, zostatok istiny/kapitálu). Každý jej riadok prepíš PRESNE tak, ako je — sumy z tabuľky, nič neprepočítavaj a nevyrovnávaj. Aj mimoriadnu (vyššiu) splátku uprostred tabuľky prepíš s jej istinou a úrokom.
- number = poradové číslo riadku z tabuľky (por. č.). Keď tabuľka nemá dátumy (napr. „por. č. kalendárneho mesiaca po mesiaci poskytnutia úveru“), due_date daj null — dátum si nevymýšľaj.
- „Nesplatné úroky“ nie sú úrok splátky — do interest_part ich nepridávaj.
- Riadok so súčtami („Sumy“, „Spolu“) nie je splátka, nevracaj ho.
- disbursement_date = deň poskytnutia (čerpania) úveru, ak je v dokumente, inak null.
- Ak dokument určuje splatnosť pravidlom namiesto dátumov:
  due_day_of_month = pevný deň v mesiaci, v ktorý sú splátky splatné (napr. 20), inak null.
  due_day_rule = deň závisí od dňa poskytnutia, napr. „úver poskytnutý 1. – 15. dňa → splatné 1. dňa, po 15. dni → 15. dňa“ → {"hranica_dna":15,"den_ak_do_hranice":1,"den_ak_po_hranici":15}; inak null.
  first_installment_months_after_disbursement = v koľkom mesiaci po mesiaci poskytnutia je prvá splátka (por. č. 1 = nasledujúci mesiac → 1), inak null.
  due_date_rule_text = pravidlo splatnosti jednou krátkou vetou, inak null.
- Keď údaj v dokumente nie je, daj null. Nič si nevymýšľaj a nič nedopočítavaj.

Úroková sadzba (pri každom druhu):
- interest_rate = výsledná ročná úroková sadzba v %, ak je v zmluve uvedená ako číslo. Pri pohyblivej sadzbe ju nedopočítavaj.
- Pohyblivá sadzba („referenčná sadzba + marža/prirážka“, „EURIBOR 1-mesačný + 4,3 % p. a.“):
  reference_rate_name = názov referenčnej sadzby presne so splatnosťou (napr. "1M EURIBOR", "3M EURIBOR", "6M PRIBOR", "€STR"),
  reference_rate_value = jej hodnota, iba ak je v dokumente uvedená číslom, interest_margin = marža v % p. a. (už po prípadnej bonifikácii, ak ju zmluva odpočítava).
  index_floor = dolná hranica referenčnej sadzby v %, ak ju zmluva uvádza (napr. „ak je EURIBOR záporný, považuje sa za nulu“ → 0), inak null.
  fixing_rule = ku ktorému dňu sa referenčná sadzba určuje, voľným textom (napr. "2 pracovné dni pred začiatkom obdobia fixácie", "priemer za predchádzajúci mesiac"),
  fixing_offset_days = počet pracovných dní pred začiatkom obdobia, ak je uvedený (napr. 2), inak null.
  rate_reset_period = ako často sa sadzba mení (dĺžka obdobia fixácie): "mesacne"|"stvrtrocne"|"polrocne"|"rocne".
- day_count = spôsob výpočtu úroku: "ACT/360" (rok s 360 dňami a skutočný počet dní), "ACT/365" (rok s 365 dňami), "30E/360" (mesiac 30 dní, rok 360), inak null.

Iba pri kontokorente (inak null):
- credit_limit = úverový rámec / limit kontokorentu. principal nechaj null, splatky [].
- account_iban = IBAN bežného účtu, ku ktorému je rámec zriadený.
- limit_fee = poplatok za úverový rámec / za nevyčerpaný limit / záväzková provízia ako suma, limit_fee_period = "mesacne"|"stvrtrocne"|"rocne".
  Ak je poplatok uvedený ako percento z limitu, daj ho do limit_fee_percent (ročne) a limit_fee nechaj null.
- valid_until = do kedy rámec platí (dátum splatnosti / ukončenia rámca). Pri dobe neurčitej null.
- interest_period = "mesacne" alebo "stvrtrocne" — ako často banka úrok strhne.

Vráť VÝHRADNE JSON bez sprievodného textu:
{"kind":"leasing"|"uver"|"kontokorent"|null,"product_name":string|null,"provider_name":string|null,"provider_ico":string|null,"provider_dic":string|null,"provider_ic_dph":string|null,"provider_street":string|null,"provider_city":string|null,"provider_zip":string|null,"provider_country":string|null,"contract_number":string|null,"variable_symbol":string|null,"currency":"EUR","principal":number|null,"interest_rate":number|null,"term_months":number|null,"first_due_date":"YYYY-MM-DD"|null,"interest_from":"YYYY-MM-DD"|null,"payment_amount":number|null,"vat_rate":number|null,"down_payment":number|null,"residual_value":number|null,"credit_limit":number|null,"account_iban":string|null,"reference_rate_name":string|null,"reference_rate_value":number|null,"interest_margin":number|null,"index_floor":number|null,"fixing_rule":string|null,"fixing_offset_days":number|null,"rate_reset_period":"mesacne"|"stvrtrocne"|"polrocne"|"rocne"|null,"day_count":"ACT/360"|"ACT/365"|"30E/360"|null,"limit_fee":number|null,"limit_fee_period":"mesacne"|"stvrtrocne"|"rocne"|null,"limit_fee_percent":number|null,"valid_until":"YYYY-MM-DD"|null,"interest_period":"mesacne"|"stvrtrocne"|null,"disbursement_date":"YYYY-MM-DD"|null,"due_day_of_month":number|null,"due_day_rule":{"hranica_dna":number,"den_ak_do_hranice":number,"den_ak_po_hranici":number}|null,"first_installment_months_after_disbursement":number|null,"due_date_rule_text":string|null,"splatky":[{"number":number,"due_date":"YYYY-MM-DD"|null,"amount":number,"principal_part":number,"interest_part":number,"vat_amount":number,"insurance_part":number,"remaining_principal":number}]}`;

/** Čítanie jednej strany — len riadky tabuľky splátok. */
const PROMPT_STRANA = `Na tejto strane dokumentu (zmluva o úvere/leasingu alebo jej príloha) môže byť časť splátkového kalendára („Prehľad splátok“, „Splátkový kalendár“).
Prepíš VŠETKY riadky tabuľky splátok z tejto strany PRESNE, riadok po riadku, nič neprepočítavaj a nevynechávaj (ani mimoriadnu splátku).
- number = poradové číslo riadku z tabuľky (por. č.), due_date = dátum splatnosti z tabuľky, ak ho tabuľka má, inak null.
- amount = celá splátka (Splátka k úhrade / Spolu), principal_part = istina, interest_part = úrok, remaining_principal = zostatok istiny (kapitálu) po splátke.
- „Nesplatné úroky“ do interest_part nepridávaj. DPH do vat_amount, poistenie do insurance_part, inak 0.
- Riadok so súčtami („Sumy“, „Spolu“) nevracaj. Sumy ako číslo ("13 893,94" → 13893.94).
Ak na strane tabuľka splátok nie je, vráť prázdne pole.
Vráť VÝHRADNE JSON: {"splatky":[{"number":number,"due_date":"YYYY-MM-DD"|null,"amount":number,"principal_part":number,"interest_part":number,"vat_amount":number,"insurance_part":number,"remaining_principal":number}]}`;

const MAX_STRAN = 20;

/**
 * Tabuľka splátok čítaná po stranách. Pri dlhom kalendári (72 riadkov na
 * dvoch a viac stranách) model niekedy celý dokument nedopíše; jedna strana
 * je krátka a vráti sa celá. Vracia riadky zo všetkých strán za sebou.
 */
async function riadkyPoStranach(base64: string): Promise<unknown[][]> {
  const { PDFDocument } = await import("pdf-lib");
  const { aiVision } = await import("./ai.server");
  const zdroj = await PDFDocument.load(Buffer.from(base64, "base64"), { ignoreEncryption: true });
  const pocet = zdroj.getPageCount();
  if (pocet < 1 || pocet > MAX_STRAN) return [];
  const out: unknown[][] = [];
  for (let i = 0; i < pocet; i++) {
    const strana = await PDFDocument.create();
    const [kopia] = await strana.copyPages(zdroj, [i]);
    strana.addPage(kopia);
    const b64 = Buffer.from(await strana.save()).toString("base64");
    try {
      const odpoved = await aiVision(b64, "application/pdf", PROMPT_STRANA, {
        maxOutputTokens: 16384,
        ucel: "financovanie",
      });
      const r = odpovedNaJson<any>(odpoved);
      out.push(Array.isArray(r?.splatky) ? r.splatky : []);
    } catch (e: any) {
      console.warn(`Strana ${i + 1} kalendára sa neprečítala:`, e?.message ?? e);
      out.push([]);
    }
  }
  return out;
}

export async function precitajZmluvu(base64: string, mimeType: string): Promise<PrecitanaZmluva> {
  const { aiVision } = await import("./ai.server");
  /*
   * Strop odpovede treba zdvihnúť ručne: kalendár na 72 splátok má vyše 5 000
   * tokenov a s predvoleným stropom sa odreže uprostred riadka.
   *
   * Vynútený JSON režim (`responseMimeType`) sa nepoužíva. Overené na zmluve
   * z ČSOB 2026-08-16: model v ňom vráti odpoveď bez poslednej zátvorky a tvári
   * sa, že skončil normálne. Bez neho pošle JSON v bloku so spätnými
   * apostrofmi, čo `odpovedNaJson` číta bez problémov.
   */
  const odpoved = await aiVision(base64, mimeType, PROMPT, {
    maxOutputTokens: 32768,
    ucel: "financovanie",
  });
  let surove = odpovedNaJson<any>(odpoved);
  const pdf = /^application\/pdf$/i.test(mimeType);
  if (!surove && pdf) {
    /*
     * Odpoveď sa nedala prečítať ani dočítať — najčastejšie dlhý kalendár,
     * ktorý model nedopísal. Hlavička zvlášť bez riadkov, riadky po stranách.
     */
    const bezRiadkov = await aiVision(
      base64,
      mimeType,
      `${PROMPT}\n\nTentoraz splátkový kalendár NEVYPISUJ — vráť "splatky": [] (riadky sa čítajú zvlášť).`,
      { maxOutputTokens: 8192, ucel: "financovanie" },
    );
    surove = odpovedNaJson<any>(bezRiadkov);
    if (surove) surove = { ...surove, splatky: zlucSuroveRiadky([], await riadkyPoStranach(base64)) };
  } else if (surove && pdf && neuplnaTabulka(surove)) {
    // Riadkov je menej, než hovorí zmluva, alebo je v poradí diera — doplnia sa po stranách.
    try {
      surove = { ...surove, splatky: zlucSuroveRiadky(surove.splatky, await riadkyPoStranach(base64)) };
    } catch (e: any) {
      console.warn("Kalendár po stranách sa neprečítal:", e?.message ?? e);
    }
  }
  if (!surove) throw new Error("Z dokumentu sa nepodarilo prečítať nič.");
  // Brána zákonných sadzieb (Patrik 16. 11.) — sadzba DPH splátok len zákonná, inak null.
  const { zakonneSadzbyZAi } = await import("./zakonne-sadzby-ai");
  const parsed = {
    ...surove,
    vat_rate: zakonneSadzbyZAi(
      { vat_rate: surove.vat_rate, supplier_country: surove.provider_country, supplier_ic_dph: surove.provider_ic_dph },
      { den: surove.first_due_date ?? null },
    ).ai.vat_rate,
  };

  const zmluva = normalizujOdpoved(parsed);
  if (!jePouzitelna(zmluva)) {
    throw new Error("Z dokumentu sa nepodarilo prečítať nič použiteľné.");
  }
  return zmluva;
}
