/**
 * Príjem dokladov e-mailom — serverová časť.
 *
 * Poštu prijíma Resend na doméne z `MAIL_PRIJEM_DOMENA` (predvolene
 * `doklady.faktero.sk`, MX záznam) a na každý mail
 * pošle webhook `email.received`. Webhook nesie len metadáta, prílohy sa dopytujú
 * cez API a sťahujú z odkazu platného hodinu.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  vyberLocalPart,
  jePrilohaDoklad,
  maPouzitelneUdaje,
  podomenaDokladov,
  celaAdresa,
  PODOMENA_DOKLADOV,
} from "./mail-prijem";
import {
  poskytovatelPotvrdenia,
  overPravostPotvrdenia,
  potvrdenieZMailu,
  rozbalTelo,
  type OdosielatelPotvrdeni,
} from "./mail-potvrdenie";
import { DRUHY_PRE_AI } from "./ostatne-doklady-citanie.server";
import { POKYN_POLOH, POKYN_POLOH_KRATKY } from "./polohy-ai";
import { pokynRozpisuDph } from "./rozpis-dph-vytazeny";
import { POKYN_CISLA_BLOCKU_TELO } from "./cislo-blocku";
import { pokynDatumov, opravDatumyVAi, POLIA_DATUMOV_DOKLADU } from "./datum-dokladu";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import {
  MAIL_LIMIT,
  dovodPretecenia,
  limitStiahnutia,
  naplanujPrilohy,
  nastavVelkost,
  preskocPrilohu,
  velkostMb,
  zaznamLimitu,
  type VysledokPrilohy,
} from "./mail-limit";
/**
 * `%` a `_` sú v adrese povolené znaky, ale v `ilike` zastupujú čokoľvek —
 * mail na „%sro%@…“ by trafil cudziu tajnú adresu. Porovnávame doslovne.
 */
function bezZastupnychZnakov(v: string): string {
  return v.replace(/[\\%_]/g, (z) => `\\${z}`);
}

/**
 * Koľko príloh z jedného mailu spracujeme a aká veľká smie byť: od
 * 2026-12-30 30 príloh, 20 MB na prílohu a 22 MB spolu (`mail-limit.ts`,
 * predtým 15 a 15 MB). Čo sa nezmestí, oznámi odpoveď odosielateľovi.
 */
const MAX_BAJTOV = MAIL_LIMIT.MAX_PRILOHA_BAJTOV;
/** Tolerancia veku podpisu — chráni pred prehratím zachytenej požiadavky. */
const TOLERANCIA_SEKUND = 300;

export type ResendPrilohaMeta = {
  id: string;
  filename?: string | null;
  size?: number | null;
  content_type?: string | null;
  download_url?: string | null;
};

/**
 * Overí podpis webhooku. Resend podpisuje cez Svix: hlavičky `svix-id`,
 * `svix-timestamp`, `svix-signature`, podpisuje sa `id.timestamp.telo` a
 * tajomstvo je base64 za predponou `whsec_`.
 */
export function overPodpisWebhooku(args: {
  telo: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  secret: string;
  teraz?: number;
}): boolean {
  const { telo, id, timestamp, signature, secret } = args;
  if (!telo || !id || !timestamp || !signature || !secret) return false;

  const cas = Number(timestamp);
  if (!Number.isFinite(cas)) return false;
  const teraz = Math.floor((args.teraz ?? Date.now()) / 1000);
  if (Math.abs(teraz - cas) > TOLERANCIA_SEKUND) return false;

  const kluc = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const ocakavany = createHmac("sha256", kluc).update(`${id}.${timestamp}.${telo}`).digest();

  // Hlavička môže niesť viac podpisov oddelených medzerou: „v1,<podpis> v1a,<iny>".
  for (const cast of signature.split(" ")) {
    const [verzia, podpis] = cast.split(",");
    if (verzia !== "v1" || !podpis) continue;
    const prijaty = Buffer.from(podpis, "base64");
    if (prijaty.length === ocakavany.length && timingSafeEqual(prijaty, ocakavany)) return true;
  }
  return false;
}

const PROMPT = `Si účtovník. Z priloženého dokladu (faktúra, blok alebo účtenka) vytiahni údaje DODÁVATEĽA, sumy a jednotlivé položky.
Vráť VÝLUČNE JSON v tvare:
{"supplier_name": string|null, "supplier_ico": string|null, "supplier_dic": string|null,
 "supplier_ic_dph": string|null, "supplier_iban": string|null, "invoice_number": string|null,
 "variable_symbol": string|null, "issue_date": "YYYY-MM-DD"|null, "due_date": "YYYY-MM-DD"|null,
 "delivery_date": "YYYY-MM-DD"|null, "tax_point_date": "YYYY-MM-DD"|null,
 "amount_without_vat": number|null, "vat_amount": number|null, "amount_total": number|null,
 "currency": string|null,
 "vat_breakdown": [{"rate": number, "base": number, "vat": number}],
 "reverse_charge": boolean, "reverse_charge_text": string|null,
 "items": [{"name": string, "quantity": number|null, "unit": string|null,
            "unit_price": number|null, "vat_rate": number|null, "total": number|null,
            "reverse_charge": boolean}],
 "items_total_with_vat": boolean|null,
 "amount_due": number|null,
 "advance_deduction": {"amount": number, "advance_invoice_number": string|null, "taxed": boolean,
                       "base": number|null, "vat": number|null, "rate": number|null}|null}
Dátum dodania ("delivery_date") hľadaj pod „Dátum dodania", „Dátum dodania tovaru/služby",
„Dátum vzniku daňovej povinnosti", „Dátum uskutočnenia zdaniteľného plnenia", „DUZP",
„Datum zdanitelného plnění" — keď na doklade nie je, null (nie dátum vystavenia).
Dátum daňovej povinnosti ("tax_point_date") vyplň LEN keď ho doklad uvádza výslovne ako samostatný
údaj „Dátum daňovej povinnosti", „Dátum vzniku daňovej povinnosti", „Datum povinnosti přiznat daň"
alebo „Steuerdatum" — vtedy ho daj sem (a ak je to jediný dátum plnenia, aj do "delivery_date").
Inak null — nedopĺňaj ho z dátumu dodania ani vystavenia. Pri bločku vždy null.
Dodávateľ je ten, KTO doklad vystavil, nie odberateľ. Sumy uveď ako čísla s bodkou.
Pridaj aj údaje ODBERATEĽA, ak sú na doklade: "buyer_name", "buyer_ico", "buyer_ic_dph", "buyer_dic"
a "buyer_iban" (len účet odberateľa/platiteľa, nikdy účet dodávateľa na úhradu) — inak null.
Pridaj ADRESU DODÁVATEĽA: "supplier_street" (ulica a číslo), "supplier_city", "supplier_zip",
"supplier_country" (kód štátu, napr. SK) a "description" — jednou vetou, čo sa fakturuje
(napr. „Stavebné práce za október"), bez názvu dodávateľa.
"intro_text" = úvodný text faktúry DOSLOVNE, tak ako je na doklade — veta nad tabuľkou položiek,
napr. „Fakturujeme Vám na základe Zmluvy o vedení účtovníctva č. SFC/2023/1303 paušál účtovné
služby za mesiac 10/2026" (bez úvodzoviek, riadky spoj medzerou, najviac 240 znakov). Nie názvy
položiek, nie súčty, nie platobné údaje. Keď na doklade taký text nie je, null.
Dátumy vždy v tvare YYYY-MM-DD; splatnosť ("due_date") hľadaj aj pod „Dátum splatnosti",
„Splatné do", „Splatnosť".
Číslo faktúry ("invoice_number") hľadaj pod „Číslo faktúry", „Faktúra č.", „Číslo dokladu", „Doklad č.",
„Faktura číslo", „Invoice No." — a aj pod skratkami, ktoré používajú operátori a energetici:
„Číslo PFA" / „PFA" (Orange), „Číslo vyúčtovania", „Číslo zúčtovacej faktúry". Vráť ho presne,
ako je na doklade. Keď doklad číslo naozaj nemá, null — nevymýšľaj ho a nedávaj sem číslo zmluvy,
zákazníka ani objednávky.
Pri bločku je "invoice_number" ${POKYN_CISLA_BLOCKU_TELO}
Variabilný symbol ("variable_symbol") hľadaj pod „Variabilný symbol", „Var. symbol", „VS",
„Variabilní symbol" aj v platobných údajoch či pri QR kóde; vráť len číslice.
Pridaj aj "constant_symbol" (KS), "specific_symbol" (ŠS), "order_number" (číslo objednávky)
a "delivery_note_number" (číslo dodacieho listu) — keď na doklade nie sú, null.
Prenesenie daňovej povinnosti: keď je na faktúre text „prenesenie daňovej povinnosti",
„§ 69 ods. 12", „reverse charge" alebo „daň odvedie odberateľ", daj "reverse_charge": true
pre celú faktúru, inak false, a do "reverse_charge_text" skopíruj tú vetu presne tak, ako je na
doklade (inak null). Keď sa to týka len niektorých položiek (napr. stavebné práce,
kovový šrot, roxor), daj "reverse_charge": true k tým položkám v "items" a celé faktúre false.

Najprv rozhodni "document_type":
- "faktura" — faktúra, zálohová faktúra, dobropis, blok, účtenka: doklad o nákupe tovaru či služby.
  Patrí sem aj vyúčtovanie služieb (telefón, internet, energie, nájom), „Stav účtu" či mesačná
  splátka za tovar od obchodníka (Orange, Telekom, e-shop) s výzvou na úhradu (VS, IBAN, splatnosť).
- "ostatny" — všetko ostatné, čo firma dostala: exekučný príkaz, predpis poistného, list alebo
  rozhodnutie úradu, výzva Sociálnej či zdravotnej poisťovne, zmluva, splátkový kalendár banky či
  leasingovej spoločnosti, upomienka, krycí list poistnej udalosti, objednávka, cenová ponuka.
Keď si nie si istý, či ide o doklad o nákupe alebo o iný dokument, daj "neviem" — druh potom vyberie účtovník.
Pri každom doklade vyplň "document_title" (nadpis, ako je vytlačený, napr. „FAKTÚRA č. 2026001",
„Pokladničný doklad", „Dobropis") a ak je na doklade, "ekasa_uid" (UID dokladu z eKasy, „O-" a 32 znakov)
a "cash_register_code" (kód pokladnice eKasa, 17 číslic) — inak null.
Pri "ostatny" vyplň aj "other_kind" (jeden z kľúčov nižšie), "other_subject" (o čom dokument je,
jednou vetou po slovensky), "other_due_date" (lehota, YYYY-MM-DD) a "summary" (1–3 vety pre
účtovníka, čo z dokumentu vyplýva). Odosielateľa daj do "supplier_name" a sumu do "amount_total".
Ak sa má podľa dokumentu platiť (predpis poistného, platobný výmer, pokuta), daj variabilný symbol
do "variable_symbol" a IBAN účtu, na ktorý sa platí, do "supplier_iban".
Kľúče pre "other_kind":
${DRUHY_PRE_AI}
Do JSON pridaj: "document_type", "other_kind", "other_subject", "other_due_date", "summary".
Pri "faktura" vyplň aj "document_subtype": "zalohova" pre zálohovú, proforma či preddavkovú
faktúru (nie je daňový doklad), "dobropis" pre dobropis či opravnú faktúru, "blocek" pre
pokladničný doklad z registračnej pokladne (eKasa), účtenku z obchodu (aj elektronickú „komerčnú
verziu účtenky", potvrdenie platby kartou z terminálu) či parkovací lístok — aj keď je to vrátenie
tovaru so zápornou sumou (bloček nie je dobropis), "danovy_doklad_k_platbe"
pre daňový doklad k prijatej platbe (k zálohe) — dodávateľ ho vystavil po prijatí našej zálohy („Daňový doklad
k prijatej platbe“, „Daňový doklad k přijaté platbě“), inak "ostra". Faktúra, ktorá len odpočítava zaplatenú zálohu,
je "ostra". Do "document_title" daj nadpis dokladu tak, ako je vytlačený.
DOKLAD O ÚHRADE: pokladničný doklad alebo potvrdenie, ktorým sa len PLATÍ faktúra („ÚHRADA FAKTÚRY",
„Úhrada faktúry č.", „Platba faktúry", „Zaplatenie faktúry"; jediný riadok je „Faktúra č. …" so sumou
a doklad nemá rekapituláciu DPH), je "document_subtype": "uhrada_faktury" — NIE "blocek" ani "ostra";
DPH si k nemu nevymýšľaj ("vat_breakdown": [] a "vat_amount": null, ak rekapitulácia DPH na ňom nie je).
Pri ňom vyplň "paid_invoice_number" (číslo uhrádzanej faktúry presne ako na doklade, napr. „0/0/0002/052152"),
"paid_amount" (zaplatená suma), "payment_date" (dátum dokladu, YYYY-MM-DD), "payment_method" a
"contains_invoice": true, keď súbor obsahuje aj samotnú faktúru s rekapituláciou DPH (vtedy údaje
dodávateľa, "invoice_number", sumy a "vat_breakdown" vyplň z tej faktúry), inak false. Pri ostatných
dokladoch "paid_invoice_number", "paid_amount", "payment_date" a "contains_invoice" null.
Pri bločku pridaj "payment_method": "hotovost" (hotovosť, v hotovosti, cash), "karta" (karta,
platobná karta, kartou, Visa, Mastercard) alebo "prevod"; keď na doklade nie je, null.
Pri bločku aj faktúre pridaj "rounding": zaokrúhlenie sumy tak, ako je na doklade
(„Zaokrúhlenie", „Haliérové vyrovnanie", napr. -0.02 alebo 0.01); "amount_total" je potom suma
po zaokrúhlení, "amount_without_vat", "vat_amount" a "vat_breakdown" sú BEZ zaokrúhlenia.
Keď zaokrúhlenie na doklade nie je, null.
Do "items" daj riadky tabuľky dokladu v poradí, v akom sú na papieri; keď doklad
položky nemá, vráť prázdne pole. Súčty, zaokrúhlenie ani „spolu" nie sú položka.
ZÁPORNÉ riadky (zľava, dobropisovaná položka, vrátenie obalu či zálohy na obal) sú položky —
daj ich do "items" so ZÁPORNOU sumou ("total", "unit_price") tak, ako sú na doklade.
ZĽAVA NA CELÝ DOKLAD: keď je zľava uvedená mimo tabuľky položiek, v súhrne pod medzisúčtom
(„Zľava", „Zľava 20 %", „Rabat", „Sleva", „Discount", napr. „Medzisúčet 450,00 / Zľava (20%) -90,00
/ Bez DPH 360,00"), pridaj ju na koniec "items" ako samostatný riadok: "name" ako na doklade
(„Zľava (20%)"), "quantity" 1, "total" a "unit_price" ZÁPORNE a v tom istom tvare ako ostatné
položky (bez DPH, keď sú položky bez DPH), "vat_rate" ako položky, ku ktorým patrí. Pri viacerých
sadzbách DPH ju rozdeľ do riadkov po sadzbách podľa súhrnu DPH. Zľavu NIKDY nevymýšľaj — riadok
pridaj LEN vtedy, keď je zľava na doklade výslovne napísaná. "vat_breakdown" a súčty ostávajú
po zľave, ako sú na doklade.
ODPOČET ZÁLOHY: riadok „Predplatba", „Záloha", „Odpočet zálohy", „Uhradené zálohou",
„Zálohová platba", „Zaplatené zálohou", „Uhradené preddavky", „Odpočítané na zálohách", „ZF č. …"
(napr. „Predplatba: (Záloh. fak. č. 20260037) -900,00", „ZF 9180431, 14.10.2026 0% -14 980,00") NIE JE položka — nedávaj ho do "items", ale do "advance_deduction":
"amount" = odpočítaná suma s DPH KLADNE (900), "advance_invoice_number" = číslo zálohovej faktúry
alebo dokladu k platbe (20260037), "taxed" = true len keď má odpočet vlastný základ a DPH / sadzbu
(zdanená záloha, daňový doklad k prijatej platbe) a vtedy "base", "vat" a "rate" (kladne); pri
nezdanenej zálohe "taxed": false a "base", "vat", "rate" null. Bez odpočtu zálohy "advance_deduction": null.
"amount_total", "amount_without_vat", "vat_amount" a "vat_breakdown" sú vždy CELÉ plnenie PRED
odpočtom zálohy („Celková fakturovaná suma", súčet položiek s DPH); sumu po odpočte („Celkom
k úhrade", „Zostáva uhradiť") daj do "amount_due". Bez zálohy je "amount_due" suma na úhradu.
Nezdanený odpočet zálohy NIKDY neznižuje "amount_without_vat" ani nie je riadkom "vat_breakdown" —
ani keď ho rekapitulácia vytlačí ZÁPORNE v stĺpci „Nie je predmetom DPH", „Oslobodené" alebo 0 %
(napr. „Odpočítané na zálohách -14 980,00" pod „Nie je predmetom DPH"): taký záporný údaj patrí len
do "advance_deduction". Kontrola: "vat_amount" = súčet "vat" a "amount_without_vat" = súčet "base"
riadkov "vat_breakdown"; "amount_total" = "amount_without_vat" + "vat_amount" (+ "rounding");
"amount_due" = "amount_total" − "advance_deduction.amount".
${pokynRozpisuDph()}
${pokynDatumov(POLIA_DATUMOV_DOKLADU.map(([k]) => k))}
Čo na doklade nie je, nechaj null — nič si nevymýšľaj.
`;

/**
 * Odkiaľ čítanie prišlo — pre prehľad využitia AI v admine (`ai_pouzitie`).
 * Bez neho sa každé čítanie zapísalo ako „Doklady z e-mailu“ bez firmy, aj keď
 * doklad odfotili v appke alebo nahrali na webe.
 */
export type KontextCitania = {
  ucel?: string;
  firma?: string | null;
  /**
   * Na odpoveď čaká prehliadač — nginx pretne požiadavku po 30 s. Vyšší model
   * číta 31–38 s (meranie 5. 11. 2026), tak sa číta rovno bežným modelom.
   * Pozadie (Nespracované, mail, import) číta vyšším.
   */
  synchronne?: boolean;
  /**
   * Deň prijatia / nahratia dokladu (YYYY-MM-DD) — podľa neho sa posudzuje,
   * či dátum v nejednoznačnom tvare (11/1/2026) dáva zmysel. Predvolene dnes.
   */
  prijate?: string | null;
};

/** Vyšší model na pozadí — keď do 90 s neodpovie, číta bežný model. */
const LIMIT_VYSSIEHO_MODELU_MS = 90_000;

/** Prečíta doklad cez Gemini. Keď sa to nepodarí, vráti null a doklad vznikne prázdny. */
export async function precitajDoklad(
  base64: string,
  mimeType: string,
  volby?: import("./vytazenie-mena").VolbyCitania | null,
  kontext?: KontextCitania,
): Promise<Record<string, unknown> | null> {
  const surove = await precitajDokladSurovo(base64, mimeType, volby, kontext);
  if (!surove) return null;
  /*
    Brána zákonných sadzieb (Patrik 16. 11.: „nesmie si vymýšľať sadzbu“) —
    každý výsledok čítania, AI aj XML, ide ďalej len so zákonnými sadzbami.
  */
  const { zakonneSadzbyZAi } = await import("./zakonne-sadzby-ai");
  /*
    Dátumy v cudzom formáte (Timotea 8. 12.: GoDaddy „11/1/2026“ = 1. 11.,
    uložené ako 11. 1.) — z doslovného textu a krajiny dodávateľa
    (`datum-dokladu.ts`). Musí ísť pred bránou sadzieb: tá berie sadzby podľa dňa.
  */
  const datumy = opravDatumyVAi(surove, { prijate: kontext?.prijate || dnesBratislava() });
  if (datumy.zmeny.length) console.warn("[mail-prijem] dátumy podľa formátu dodávateľa:", datumy.zmeny.join("; "));
  const { ai, zmeny } = zakonneSadzbyZAi(datumy.ai, { krajina: await krajinaFirmyCitania(kontext?.firma) });
  if (zmeny.length) console.warn("[mail-prijem] sadzby DPH mimo zákonných:", zmeny.join("; "));
  return ai;
}

/** Krajina firmy pre bránu sadzieb (SK, keď firmu nepoznáme). */
async function krajinaFirmyCitania(firma: string | null | undefined): Promise<string | null> {
  if (!firma) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("companies").select("country").eq("id", firma).maybeSingle();
    return (data as { country?: string | null } | null)?.country ?? null;
  } catch {
    return null;
  }
}

async function precitajDokladSurovo(
  base64: string,
  mimeType: string,
  volby?: import("./vytazenie-mena").VolbyCitania | null,
  kontext?: KontextCitania,
): Promise<Record<string, unknown> | null> {
  /*
    Faktúra so strojovými údajmi (ISDOC, ZUGFeRD / Factur-X, UBL — vložené v
    PDF alebo ako samotné XML) sa nečíta z obrázka: údaje sú presné a AI by
    sa mohla pomýliť. Keď XML nie je alebo mu nerozumieme, číta AI ako doteraz.
  */
  try {
    const { dokladZPrilohy } = await import("./pdf-prilohy.server");
    const zXml = await dokladZPrilohy(new Uint8Array(Buffer.from(base64, "base64")), mimeType);
    if (zXml) return zXml;
  } catch (e: any) {
    console.warn("[mail-prijem] vložené XML sa nepodarilo prečítať:", e?.message ?? e);
  }
  try {
    const { aiVision } = await import("./ai.server");
    // Uprednostnená domáca mena firmy (nastavenie Nespracovaných) — doplnok pokynu.
    const { pokynCitania } = await import("./vytazenie-mena");
    let kto: "gemini" | "openai" | "anthropic" | null = null;
    const odpoved = await aiVision(
      base64,
      mimeType,
      pokynCitania(PROMPT + (kontext?.synchronne ? POKYN_POLOH_KRATKY : POKYN_POLOH), volby),
      {
        ucel: kontext?.ucel ?? "doklad-z-posty",
        firma: kontext?.firma ?? null,
        odpovedal: (p) => (kto = p),
        // Doklady číta vyšší model (`modelGeminiVytazenie`), pri zlyhaní bežný.
        vytazenie: kontext?.synchronne ? false : { limitMs: LIMIT_VYSSIEHO_MODELU_MS },
        // Fotky v PDF (METRO, RHJ 16. 11.) sa v predvolenom rozlíšení čítali s vymyslenými číslami.
        vysokeRozlisenie: process.env.GEMINI_VYSOKE_ROZLISENIE !== "0",
      },
    );
    const json = odpoved.match(/\{[\s\S]*\}/)?.[0];
    const ai = json ? (JSON.parse(json) as Record<string, unknown>) : null;
    // Polohy údajov (zvýraznenie v náhľade) vie presne len Gemini — od náhrady sa zahodia.
    if (ai && kto !== "gemini") delete ai.field_locations;
    /*
      Náhradný model (Gemini zlyhal — 14.–16. 11. strop kreditu) čítal fotky
      s vymyslenými číslami. Doklad nesie príznak a v Nespracovaných ukáže
      upozornenie „over údaje“ (`kontrola-udajov-dokladu.ts`).
    */
    if (ai && kto === "openai") ai.citane_nahradou = "openai";
    return ai;
  } catch (e: any) {
    console.error("[mail-prijem] čítanie dokladu zlyhalo:", e?.message ?? e);
    return null;
  }
}

/**
 * Celý prijatý mail vrátane tela a hlavičiek. Webhook nesie len metadáta —
 * text, HTML ani `Authentication-Results` v ňom nie sú, a práve tie treba na
 * potvrdenie preposielania a na overenie, že mail je naozaj od Googlu.
 */
export async function obsahMailu(emailId: string, apiKey: string): Promise<Record<string, any>> {
  const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!r.ok) {
    const telo = (await r.text()).slice(0, 200);
    throw new Error(`Resend obsah mailu: ${r.status} ${telo}`);
  }
  return (await r.json()) as Record<string, any>;
}

/** Stiahne prílohu z Resendu (odkaz platí hodinu). */
export async function stiahniPrilohu(
  priloha: ResendPrilohaMeta,
): Promise<{ bajty: Buffer } | { chyba: string }> {
  if (!priloha.download_url) return { chyba: "chýba odkaz na stiahnutie" };
  const r = await fetch(priloha.download_url);
  if (!r.ok) return { chyba: `stiahnutie zlyhalo (${r.status})` };
  return { bajty: Buffer.from(await r.arrayBuffer()) };
}

/**
 * Stiahne prílohu, ale nikdy nie viac než `maxBajtov` do pamäte — keď telo
 * limit pretečie, sťahovanie sa preruší (`prilisVelka`). Metadátam Resendu o
 * veľkosti sa slepo neverí.
 */
export async function stiahniPrilohuSLimitom(
  priloha: ResendPrilohaMeta,
  maxBajtov: number,
): Promise<{ bajty: Buffer } | { chyba: string } | { prilisVelka: true; nacitane: number }> {
  if (!priloha.download_url) return { chyba: "chýba odkaz na stiahnutie" };
  const r = await fetch(priloha.download_url);
  if (!r.ok) return { chyba: `stiahnutie zlyhalo (${r.status})` };
  const dlzka = Number(r.headers.get("content-length"));
  if (Number.isFinite(dlzka) && dlzka > maxBajtov) {
    await r.body?.cancel().catch(() => {});
    return { prilisVelka: true, nacitane: dlzka };
  }
  if (!r.body) return { bajty: Buffer.from(await r.arrayBuffer()) };
  const casti: Buffer[] = [];
  let spolu = 0;
  const citac = r.body.getReader();
  for (;;) {
    const { done, value } = await citac.read();
    if (done) break;
    spolu += value.byteLength;
    if (spolu > maxBajtov) {
      await citac.cancel().catch(() => {});
      return { prilisVelka: true, nacitane: spolu };
    }
    casti.push(Buffer.from(value));
  }
  return { bajty: Buffer.concat(casti) };
}

export async function prilohyMailu(emailId: string, apiKey: string): Promise<ResendPrilohaMeta[]> {
  const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}/attachments`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!r.ok) {
    const telo = (await r.text()).slice(0, 200);
    // Najčastejšia príčina: kľúč smie len posielať. Bez tejto vety sa z hlášky
    // Resendu nedá uhádnuť, že chýba druhý kľúč.
    const rada =
      r.status === 401 && /restricted/i.test(telo)
        ? " — kľúč nemá právo čítať prijatú poštu, doplňte RESEND_INBOUND_API_KEY"
        : "";
    throw new Error(`Resend prílohy: ${r.status} ${telo}${rada}`);
  }
  const json: any = await r.json();
  return (json?.data ?? []) as ResendPrilohaMeta[];
}

export type PrijatyMail = {
  email_id: string;
  from?: string | null;
  subject?: string | null;
  to?: (string | null)[] | null;
  received_for?: (string | null)[] | null;
};

export type VysledokPrijmu = {
  stav: "hotovo" | "bez_prilohy" | "neznama_adresa" | "potvrdenie" | "chyba" | "odmietnute" | "duplicita";
  vytvorenych: number;
  detail?: string;
};

/**
 * Potvrdenie preposielania (dnes Gmail).
 *
 * Uloží sa z neho **len** kód, odkaz a schránka, z ktorej sa preposiela — telo
 * mailu nikam neputuje. Mail, ktorý neprejde overením pravosti, sa zahodí:
 * inak by stačilo poslať firme mail „od Googlu" s vlastným odkazom a používateľ
 * by si odklikol cudzie preposielanie.
 */
async function ulozPotvrdeniePreposielania(args: {
  supabaseAdmin: any;
  companyId: string;
  emailId: string;
  apiKey: string;
  predmet: string | null;
  poskytovatel: OdosielatelPotvrdeni;
  naseAdresy: (string | null | undefined)[];
}): Promise<string> {
  const obsah = await obsahMailu(args.emailId, args.apiKey);

  const pravost = overPravostPotvrdenia({
    headers: obsah.headers ?? null,
    spf: obsah.spf,
    dkim: obsah.dkim,
    domena: args.poskytovatel.domena,
    authservId: process.env.MAIL_AUTHSERV_ID ?? null,
  });
  if (!pravost.ok) {
    // Do logu ide len zoznam názvov hlavičiek — podľa neho sa dá zistiť, či ich
    // Resend vôbec posiela, a pritom sa nikam nevypíše obsah cudzieho mailu.
    console.warn(
      `[mail-prijem] potvrdenie od ${args.poskytovatel.adresa} zahodené: ${pravost.dovod}` +
        ` (hlavičky: ${Object.keys(obsah.headers ?? {}).join(", ") || "žiadne"})`,
    );
    return `Potvrdenie preposielania zahodené — ${pravost.dovod}.`;
  }

  const udaje = potvrdenieZMailu({
    provider: args.poskytovatel.provider,
    predmet: args.predmet,
    text: rozbalTelo(obsah.text),
    html: rozbalTelo(obsah.html),
    naseAdresy: args.naseAdresy,
  });

  if (!udaje.code && !udaje.confirm_url) {
    console.warn("[mail-prijem] v potvrdení nebol kód ani odkaz");
    return "Potvrdenie preposielania prišlo, ale kód ani odkaz sa v ňom nenašli.";
  }

  const { error } = await args.supabaseAdmin.from("inbox_verifications").insert({
    company_id: args.companyId,
    provider: udaje.provider,
    source_email: udaje.source_email,
    code: udaje.code,
    confirm_url: udaje.confirm_url,
  });
  if (error) throw new Error(`zápis potvrdenia zlyhal: ${error.message}`);

  const odkial = udaje.source_email ? ` z ${udaje.source_email}` : "";
  return `Potvrdenie preposielania${odkial} — kód ${udaje.code ?? "sa nenašiel, použite odkaz"}.`;
}

/**
 * Spracuje jeden prijatý mail: nájde firmu podľa adresy, stiahne prílohy, uloží ich
 * a z každej založí prijatú faktúru. Do `inbox_messages` zapíše, ako to dopadlo —
 * bez toho by používateľ nemal ako zistiť, prečo sa doklad neobjavil.
 */
/** Adresa odosielateľa z „Meno <adresa>" a jej zhoda s povolenými (adresa alebo @doména). */
export function odosielatelPovoleny(od: string | null, povoleni: string[]): boolean {
  const m = String(od ?? "").match(/<([^>]+)>/);
  const adresa = (m ? m[1] : String(od ?? "")).trim().toLowerCase();
  if (!adresa) return false;
  const domena = adresa.includes("@") ? adresa.slice(adresa.indexOf("@")) : "";
  return povoleni.some(
    (p) =>
      p === adresa ||
      (p.startsWith("@") && p === domena) ||
      (!p.includes("@") && domena === `@${p}`),
  );
}

/** Výstraha, keď je doklad vystavený na iného odberateľa; inak `null`. */
export function cudziOdberatel(
  ai: Record<string, unknown> | null,
  firma: { ico: string; icDph: string },
): string | null {
  const ico = String(ai?.buyer_ico ?? "").replace(/\s/g, "");
  const icDph = String(ai?.buyer_ic_dph ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  if (ico && firma.ico && ico !== firma.ico)
    return `Pozor: doklad je vystavený na iného odberateľa (IČO ${ico})`;
  if (!ico && icDph && firma.icDph && icDph !== firma.icDph)
    return `Pozor: doklad je vystavený na iného odberateľa (IČ DPH ${icDph})`;
  return null;
}

/** Príloha, ktorú už stiahol a prečítal rozdeľovač — druhýkrát sa nesťahuje ani nečíta. */
export type PredcitanaPriloha = { bajty: Buffer; ai: Record<string, unknown> | null };

/**
 * Spracovanie za konkrétnu firmu, keď adresu neurčuje príjemca mailu, ale
 * rozdeľovač alebo ručné priradenie. `lenPrilohy` obmedzí, ktoré prílohy
 * patria tejto firme (jeden mail môže niesť doklady viacerých firiem).
 */
export type SmerovanieMailu = {
  /** `user_id` = autor dokladov (pri rozdeľovači jeho používateľ). */
  adresa: { id: string; company_id: string; user_id: string | null; active: boolean };
  lenPrilohy?: string[];
  predcitane?: Map<string, PredcitanaPriloha>;
  /** Mail prišiel na rozdeľovač; veta do poznámky, prečo doklad skončil v tejto firme. */
  rozdelovac?: { poznamka: string };
};

export async function spracujPrijatyMail(
  mail: PrijatyMail,
  smer?: SmerovanieMailu,
): Promise<VysledokPrijmu> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  let adresa: { id: string; company_id: string; user_id: string | null; active: boolean } | null =
    smer?.adresa ?? null;
  let localPart = "";
  if (!adresa) {
    localPart =
      vyberLocalPart(
        [...(mail.to ?? []), ...(mail.received_for ?? [])],
        podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA),
      ) ?? "";
    if (!localPart) return { stav: "neznama_adresa", vytvorenych: 0 };

    /*
      Notifikácia banky o pohybe na účte (`banka-<token>@…`). Nie je to doklad —
      ide do bankových pohybov, nie do Nespracovaných.
    */
    const { tokenNotifikacii } = await import("./banka-notifikacie");
    const tokenBanky = tokenNotifikacii(localPart);
    if (tokenBanky) {
      const { prijmiBankovuNotifikaciu } = await import("./banka-notifikacie.server");
      const stav = await prijmiBankovuNotifikaciu({
        emailId: mail.email_id,
        token: tokenBanky,
        from: mail.from ?? null,
        subject: mail.subject ?? null,
        naseAdresy: [
          celaAdresa(localPart, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)),
          ...(mail.to ?? []),
          ...(mail.received_for ?? []),
        ],
      });
      return {
        stav:
          stav === "neznama_adresa"
            ? "neznama_adresa"
            : stav === "potvrdenie"
              ? "potvrdenie"
              : stav === "chyba"
                ? "chyba"
                : "hotovo",
        vytvorenych: stav === "spracovane" ? 1 : 0,
        detail: stav,
      };
    }

    /*
    Odpoveď na požiadavku v help desku (`podpora-<token>@…`). Nie je to doklad
    a s adresami firiem nemá nič spoločné — ide rovno do vlákna.
  */
    const { tokenZAdresy } = await import("./podpora");
    const token = tokenZAdresy(localPart);
    if (token) {
      const { prijmiOdpovedEmailom } = await import("./podpora.server");
      const stav = await prijmiOdpovedEmailom({
        emailId: mail.email_id,
        od: mail.from ?? null,
        token,
      });
      return { stav, vytvorenych: 0 };
    }

    const { data: najdena } = await supabaseAdmin
      .from("inbox_addresses")
      .select("id, company_id, user_id, active")
      .ilike("local_part", bezZastupnychZnakov(localPart))
      .maybeSingle();
    adresa = najdena;

    if (!adresa) {
      // Rozdeľovač: jedna adresa používateľa pre všetky jeho firmy.
      const { data: rozdelovac } = await supabaseAdmin
        .from("mail_rozdelovace")
        .select("user_id, active")
        .ilike("local_part", bezZastupnychZnakov(localPart))
        .maybeSingle();
      if (rozdelovac?.active) {
        const { rozdelMail } = await import("./mail-rozdelovac.server");
        return rozdelMail(mail, rozdelovac.user_id);
      }
    }
  }

  if (!adresa || !adresa.active) return { stav: "neznama_adresa", vytvorenych: 0 };
  const adresaFirmy = adresa;
  /*
    Autor dokladov: rozdeľovač ho určil sám (jeho používateľ). Mail priamo na
    adresu firmy — spoločná adresa nemá autora (nie je to doklad toho, kto ju
    kedysi založil), staršia osobná adresa jej vlastníka, kým je členom firmy.
  */
  const autorId: string | null = smer
    ? adresa.user_id
    : await (await import("./spolocna-adresa.server")).autorDokladuZAdresy(supabaseAdmin, adresa);

  const odosielatel = (mail.from ?? "").trim() || null;
  const predmet = (mail.subject ?? "").trim() || null;

  /*
    Povolení odosielatelia (ako v Doklado): keď si ich firma nastavila, doklad
    od iného odosielateľa sa nezaloží — len sa zapíše, že prišiel a bol
    odmietnutý. Potvrdenie preposielania od Gmailu a spol. ide vždy.
  */
  const { data: firma } = await supabaseAdmin
    .from("companies")
    .select(
      "mail_povoleni_odosielatelia, mail_ukladat_bez_dokladu, ico, ic_dph, name, country, uctovanie_nastavenia",
    )
    .eq("id", adresa.company_id)
    .maybeSingle();
  // Uprednostnená domáca mena pri vyťažení (nastavenie Nespracovaných dokladov).
  const volbyCitania = await (async () => {
    const { nastaveniaNespracovanych } = await import("./nespracovane-nastavenia");
    const { menaPreVytazenie } = await import("./vytazenie-mena");
    const n = nastaveniaNespracovanych((firma as any)?.uctovanie_nastavenia);
    return {
      domacaMena: menaPreVytazenie(n.domacaMena, (firma as any)?.country),
      predponyObjednavky: n.predponyObjednavky,
    };
  })();
  const firmaUdaje = {
    ico: String((firma as any)?.ico ?? "").replace(/\s/g, ""),
    icDph: String((firma as any)?.ic_dph ?? "")
      .replace(/\s/g, "")
      .toUpperCase(),
  };
  const povoleni: string[] = ((firma as any)?.mail_povoleni_odosielatelia ?? []).map((x: string) =>
    String(x).trim().toLowerCase(),
  );
  if (
    povoleni.length &&
    !poskytovatelPotvrdenia(odosielatel) &&
    !odosielatelPovoleny(odosielatel, povoleni)
  ) {
    await supabaseAdmin.from("inbox_messages").insert({
      company_id: adresa.company_id,
      address_id: adresa.id,
      provider_email_id: mail.email_id,
      from_email: odosielatel,
      subject: predmet,
      status: "odmietnute",
      detail: "Odosielateľ nie je medzi povolenými.",
    });
    return { stav: "odmietnute", vytvorenych: 0 };
  }

  const { data: zaznam } = await supabaseAdmin
    .from("inbox_messages")
    .insert({
      company_id: adresa.company_id,
      address_id: adresa.id,
      provider_email_id: mail.email_id,
      from_email: odosielatel,
      subject: predmet,
      status: "prijate",
    })
    .select("id")
    .single();

  async function doprav(
    stav: string,
    detail: string | null,
    pocet: number,
    faktury: string[],
    ostatne: string[] = [],
    nespracovane: string[] = [],
  ) {
    if (zaznam?.id) {
      await supabaseAdmin
        .from("inbox_messages")
        .update({
          status: stav,
          detail,
          attachment_count: pocet,
          created_invoice_ids: faktury,
          created_other_ids: ostatne,
          created_nespracovane_ids: nespracovane,
        })
        .eq("id", zaznam.id);
    }
    // Mail z rozdeľovača na adresu firmy neprišiel — jej „posledný mail“ sa nemení
    // (podľa neho sa vyberá spoločná adresa).
    if (!smer?.rozdelovac)
      await supabaseAdmin
        .from("inbox_addresses")
        .update({ last_received_at: new Date().toISOString() })
        .eq("id", adresaFirmy.id);
  }

  try {
    /*
     * Prílohy prijatého mailu treba z Resendu **čítať**, kým odosielací kľúč
     * má zámerne len právo posielať — inak by jeho únik znamenal prístup k
     * celej pošte. Preto vlastný kľúč; keď nie je, skúsi sa odosielací, aby
     * to na inštalácii s jedným plnohodnotným kľúčom fungovalo tiež.
     */
    const apiKey = (process.env.RESEND_INBOUND_API_KEY || process.env.RESEND_API_KEY)?.trim();
    if (!apiKey) throw new Error("RESEND_INBOUND_API_KEY ani RESEND_API_KEY nie je nastavený");

    /*
      Potvrdenie preposielania od poskytovateľa pošty ide vlastnou cestou a
      **nesmie** sa dostať do bežného spracovania: nie je to doklad a jeho telo
      nemá čo skončiť v prijatých faktúrach.
    */
    const poskytovatel = poskytovatelPotvrdenia(odosielatel);
    if (poskytovatel) {
      const detail = await ulozPotvrdeniePreposielania({
        supabaseAdmin,
        companyId: adresa.company_id,
        emailId: mail.email_id,
        apiKey,
        predmet,
        poskytovatel,
        naseAdresy: [
          celaAdresa(localPart, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)),
          ...(mail.to ?? []),
          ...(mail.received_for ?? []),
        ],
      });
      await doprav("potvrdenie", detail, 0, []);
      return { stav: "potvrdenie", vytvorenych: 0, detail };
    }

    /*
      Text mailu sa uloží, aby sa dal pri doklade ukázať („Zdrojový e-mail").
      Potvrdenie preposielania sem nedôjde — jeho telo sa zámerne neukladá.
      Bez textu sa doklad spracuje aj tak.
    */
    let textPreUlozenie: string | null = null;
    let komuPreUlozenie: string | null = null;
    /** Hlavičky pre rozhodnutie, či smieme odpovedať (automat, overený odosielateľ). */
    let hlavickyMailu: Record<string, unknown> | null = null;
    if (zaznam?.id) {
      try {
        const obsah = await obsahMailu(mail.email_id, apiKey);
        hlavickyMailu =
          obsah.headers && typeof obsah.headers === "object" ? (obsah.headers as Record<string, unknown>) : null;
        const { textMailu } = await import("./zdrojovy-mail");
        textPreUlozenie = textMailu(rozbalTelo(obsah.text), rozbalTelo(obsah.html));
        komuPreUlozenie =
          (Array.isArray(obsah.to) ? obsah.to.join(", ") : (obsah.to ?? null)) || null;
        await supabaseAdmin
          .from("inbox_messages")
          .update({
            text_mailu: textPreUlozenie,
            to_email: komuPreUlozenie,
          })
          .eq("id", zaznam.id);
      } catch (e: any) {
        console.warn(
          "[mail-prijem] text mailu sa neuložil:",
          String(e?.message ?? e).slice(0, 200),
        );
      }
    }

    const vsetky = await prilohyMailu(mail.email_id, apiKey);
    const lenObrazkyAPdf = vsetky.filter((p) =>
      jePrilohaDoklad(p.content_type, p.filename, p.size),
    );
    /*
      Faktúra poslaná len ako ISDOC (bez PDF) je tiež doklad — údaje v nej sú
      presné. Keď PDF v maile je, ISDOC sa použije ako zdroj údajov k nemu
      (`zXmlVedla`) a samostatný doklad z neho nevzniká, inak by bol dvakrát.
    */
    const vsetkyDoklady = lenObrazkyAPdf.some(
      (p) => /pdf/i.test(p.content_type ?? "") || /\.pdf$/i.test(p.filename ?? ""),
    )
      ? lenObrazkyAPdf
      : [...lenObrazkyAPdf, ...vsetky.filter((p) => /\.isdoc$/i.test(p.filename ?? ""))];
    // Pri rozdelenom maile sa o podpisoch a logách hovorí len raz, nie za každú firmu.
    const podpisy = smer?.lenPrilohy ? 0 : vsetky.length - vsetkyDoklady.length;
    const doklady = smer?.lenPrilohy
      ? vsetkyDoklady.filter((p) => smer.lenPrilohy!.includes(p.id))
      : vsetkyDoklady;

    if (!doklady.length) {
      /*
        „Ukladať aj e-maily bez dokladu“: mail sa uloží do Nespracovaných ako
        PDF s textom (faktúra v tele mailu, odkaz na stiahnutie). Pri
        rozdeľovači nie — ten mail rozdeľuje podľa príloh, bez nich nevie,
        do ktorej firmy patrí.
      */
      if ((firma as any)?.mail_ukladat_bez_dokladu && !smer?.rozdelovac && !smer?.lenPrilohy) {
        try {
          const { pdfZMailu } = await import("./mail-na-pdf.server");
          const pdf = await pdfZMailu({
            od: odosielatel,
            komu: komuPreUlozenie,
            predmet,
            prijate: new Date().toLocaleString("sk-SK", { timeZone: "Europe/Bratislava" }),
            text: textPreUlozenie,
          });
          const { zalozNespracovany } = await import("./nespracovane.server");
          const n = await zalozNespracovany(supabaseAdmin, {
            companyId: adresaFirmy.company_id,
            userId: autorId,
            zdroj: "mail",
            bajty: Buffer.from(pdf),
            nazov: `${
              (predmet ?? "e-mail")
                .replace(/[\\/:*?"<>|]+/g, " ")
                .slice(0, 80)
                .trim() || "e-mail"
            }.pdf`,
            mime: "application/pdf",
            poznamka:
              [
                odosielatel ? `E-mail bez prílohy od ${odosielatel}` : "E-mail bez prílohy",
                predmet ? `predmet „${predmet.slice(0, 120)}“` : null,
              ]
                .filter(Boolean)
                .join(", ") + ".",
            inboxMessageId: zaznam?.id ?? null,
          });
          await doprav(
            "hotovo",
            "Mail bez dokladu uložený do Nespracovaných ako PDF s textom.",
            vsetky.length,
            [],
            [],
            [n.id],
          );
          return { stav: "hotovo", vytvorenych: 1 };
        } catch (e: any) {
          console.warn(
            "[mail-prijem] mail bez dokladu sa neuložil:",
            String(e?.message ?? e).slice(0, 200),
          );
        }
      }
      await doprav("bez_prilohy", "Mail neobsahoval PDF ani fotku dokladu.", vsetky.length, []);
      return { stav: "bez_prilohy", vytvorenych: 0 };
    }

    const dnes = dnesBratislava();
    const vytvorene: string[] = [];
    const poznamky: string[] = [];
    /** Prílohy preskočené preto, že ten istý súbor už vo firme je. */
    let duplicitnych = 0;
    const dupl = await import("./duplicita-suboru");
    const { odtlacokSuboru, najdiRovnakySubor } = await import("./duplicita-suboru.server");

    /*
      Česká faktúra často príde ako PDF a vedľa neho ISDOC (alebo XML) s tým
      istým menom. Údaje sa potom berú z XML — sú presné. Párujú sa podľa mena
      bez prípony; keď je v maile jediné PDF a jediné XML, patria k sebe.
    */
    const kmen = (n?: string | null) => (n ?? "").toLowerCase().replace(/\.[^.]+$/, "");
    const xmlPrilohy = vsetky.filter(
      (p) => /\.(isdoc|xml)$/i.test(p.filename ?? "") && (p.size ?? 0) < 5_000_000,
    );
    const pdfPrilohy = doklady.filter(
      (p) => /pdf/i.test(p.content_type ?? "") || /\.pdf$/i.test(p.filename ?? ""),
    );
    async function zXmlVedla(priloha: ResendPrilohaMeta): Promise<Record<string, unknown> | null> {
      const par =
        xmlPrilohy.find((x) => kmen(x.filename) === kmen(priloha.filename)) ??
        (xmlPrilohy.length === 1 && pdfPrilohy.length === 1 && pdfPrilohy[0]!.id === priloha.id
          ? xmlPrilohy[0]
          : null);
      if (!par) return null;
      // Stiahnuté vopred (odkaz Resendu platí hodinu); inak ešte skúsiť.
      let bajtyXml = stiahnuteXml.get(par.id);
      if (!bajtyXml) {
        const s = await stiahniPrilohuSLimitom(par, 5_000_000);
        if (!("bajty" in s)) return null;
        bajtyXml = s.bajty;
      }
      const { dokladZXml } = await import("./doklad-xml");
      return dokladZXml(bajtyXml.toString("utf8"));
    }
    function parXml(priloha: ResendPrilohaMeta): ResendPrilohaMeta | null {
      return (
        xmlPrilohy.find((x) => kmen(x.filename) === kmen(priloha.filename)) ??
        (xmlPrilohy.length === 1 && pdfPrilohy.length === 1 && pdfPrilohy[0]!.id === priloha.id
          ? xmlPrilohy[0]!
          : null)
      );
    }
    const stiahnuteXml = new Map<string, Buffer>();

    /*
      Limit mailu (30 príloh, 20 MB na prílohu, 22 MB spolu): spracuje sa, čo
      sa zmestí, v poradí príloh. Všetko sa najprv stiahne a až potom číta —
      odkaz Resendu platí hodinu a 30 čítaní vyšším modelom môže trvať dlhšie.
    */
    const menoPrilohy = (p: ResendPrilohaMeta) => p.filename ?? "príloha";
    let plan = naplanujPrilohy(
      doklady.map((p) => ({ id: p.id, meno: menoPrilohy(p), velkost: p.size ?? null })),
    );
    const stiahnute = new Map<string, Buffer>();
    /** Výsledok každej prílohy pre odpoveď o limite: doklad vznikol, alebo prečo nie. */
    const vysledky = new Map<string, VysledokPrilohy>();
    /*
      22 MB spolu sa stráži aj podľa skutočných bajtov: priebežný súčet, každá
      ďalšia príloha smie mať najviac zvyšok do limitu a viac sa do pamäte
      nestiahne. Čo pretečie, je preskočené (nad 20 MB / nad 22 MB spolu).
    */
    let stiahnuteSpolu = 0;
    for (const priloha of doklady) {
      if (!plan.spracovat.includes(priloha.id)) continue;
      const uz = smer?.predcitane?.get(priloha.id);
      if (uz) {
        stiahnuteSpolu += uz.bajty.length;
        continue;
      }
      const limit = limitStiahnutia(stiahnuteSpolu);
      const s = await stiahniPrilohuSLimitom(priloha, limit);
      if ("chyba" in s) {
        poznamky.push(`${menoPrilohy(priloha)}: ${s.chyba}`);
        vysledky.set(priloha.id, "stiahnutie");
        continue;
      }
      if ("prilisVelka" in s) {
        plan = preskocPrilohu(plan, { id: priloha.id, velkost: s.nacitane, dovod: dovodPretecenia(limit) });
        continue;
      }
      stiahnuteSpolu += s.bajty.length;
      plan = nastavVelkost(plan, priloha.id, s.bajty.length);
      stiahnute.set(priloha.id, s.bajty);
      // Sprievodné ISDOC/XML k PDF tiež hneď — o hodinu by odkaz neplatil.
      const par = parXml(priloha);
      if (par && !stiahnuteXml.has(par.id)) {
        const x = await stiahniPrilohuSLimitom(par, 5_000_000);
        if ("bajty" in x) stiahnuteXml.set(par.id, x.bajty);
      }
    }
    for (const p of plan.preskocene) {
      const dovod =
        p.dovod === "velka"
          ? `väčšia než 20 MB (${velkostMb(p.velkost ?? 0)}), preskočená`
          : p.dovod === "pocet"
            ? `nad limit ${MAIL_LIMIT.MAX_PRILOH} príloh, preskočená`
            : "nad limit 22 MB na e-mail, preskočená";
      poznamky.push(`${p.meno}: ${dovod}`);
    }

    for (const priloha of doklady) {
      if (!plan.spracovat.includes(priloha.id)) continue;
      const uz = smer?.predcitane?.get(priloha.id);
      let bajty: Buffer;
      if (uz) bajty = uz.bajty;
      else {
        const b = stiahnute.get(priloha.id);
        if (!b) continue; // nestiahla sa — dôvod už je v poznámkach
        bajty = b;
        stiahnute.delete(priloha.id);
      }
      if (bajty.length > MAX_BAJTOV) {
        poznamky.push(`${priloha.filename ?? "príloha"}: väčšia než 20 MB, preskočená`);
        vysledky.set(priloha.id, "chyba");
        continue;
      }

      const mime = (priloha.content_type ?? "application/pdf").split(";")[0]!.trim();
      const pripona = (priloha.filename?.split(".").pop() ?? "pdf").toLowerCase().slice(0, 5);

      /*
        Ten istý súbor (SHA-256) už vo firme je — v Nespracovaných alebo
        vytvorený z nich. Nový nespracovaný nevznikne; dôvod ide do denníka
        mailov. Kontrola je pred čítaním, aby AI nečítala doklad zbytočne.
      */
      const hash = odtlacokSuboru(bajty);
      {
        const { duplicita } = await najdiRovnakySubor(supabaseAdmin, adresaFirmy.company_id, hash);
        if (duplicita) {
          poznamky.push(`${priloha.filename ?? "príloha"}: ${dupl.textDuplicity(duplicita)}, preskočené`);
          duplicitnych++;
          vysledky.set(priloha.id, "duplicita");
          continue;
        }
      }

      /*
        Zaheslované PDF (25. 11.): skúsia sa uložené heslá firmy (najprv tie
        k tomuto odosielateľovi). Bez hesla sa nečíta — AI by nič nevidela a
        príloha by sa zahodila ako „nevyzerá ako doklad“. Pôjde do
        Nespracovaných s výzvou na heslo.
      */
      let zaheslovanaPriloha = false;
      if (!uz) {
        const { jePdf, pripravPdf } = await import("./pdf-heslo.server");
        if (jePdf(mime, priloha.filename, bajty)) {
          const p = await pripravPdf(supabaseAdmin, adresaFirmy.company_id, bajty, { odosielatel });
          if (p.zmenene) bajty = p.bajty;
          zaheslovanaPriloha = p.zaheslovane;
        }
      }

      // Čítanie ide pred uložením: od neho závisí, do ktorého kbelíka súbor patrí.
      const ai = zaheslovanaPriloha
        ? null
        : uz
        ? uz.ai
        : ((await zXmlVedla(priloha).catch(() => null)) ??
          (await precitajDoklad(bajty.toString("base64"), mime, volbyCitania, {
            firma: adresa.company_id,
          })));

      /*
        Z prílohy, z ktorej sa nedá prečítať ani dodávateľ, ani číslo, ani
        suma, doklad nevznikne. Bývajú to logá a podpisy, ktoré prešli cez
        meno a veľkosť — prázdna faktúra „Neurčený dodávateľ“ za 0 € je horšia
        než žiadna, lebo ju musí niekto ručne mazať.
      */
      if (!zaheslovanaPriloha && !maPouzitelneUdaje(ai)) {
        poznamky.push(`${priloha.filename ?? "príloha"}: nevyzerá ako doklad, preskočené`);
        vysledky.set(priloha.id, "nie_doklad");
        continue;
      }
      if (zaheslovanaPriloha) poznamky.push(`${priloha.filename ?? "príloha"}: PDF je chránené heslom, čaká na heslo`);

      /*
        Ako v Doklado: príloha nejde rovno medzi prijaté faktúry ani ostatné
        doklady, ale do Nespracovaných. AI navrhne druh (faktúra, zálohová,
        dobropis, bloček, iný doklad) a predvyplní údaje; človek ich
        skontroluje, zaúčtuje a vytvorí. Kontrola cudzieho odberateľa ide
        do poznámky, aby ju videl pri spracovaní.
      */
      const meno = priloha.filename ?? `priloha.${pripona}`;
      const cudzi = cudziOdberatel(ai, firmaUdaje);
      if (cudzi) poznamky.push(`${meno}: ${cudzi}`);
      const odkial = [
        odosielatel ? `Prišlo e-mailom od ${odosielatel}` : "Prišlo e-mailom",
        predmet ? `predmet „${predmet.slice(0, 120)}“` : null,
      ]
        .filter(Boolean)
        .join(", ");
      try {
        const { zalozNespracovany } = await import("./nespracovane.server");
        const n = await zalozNespracovany(supabaseAdmin, {
          companyId: adresaFirmy.company_id,
          userId: autorId,
          zdroj: "mail",
          bajty,
          nazov: meno,
          mime,
          ai: zaheslovanaPriloha ? undefined : ai,
          odosielatel,
          poznamka: [odkial + ".", smer?.rozdelovac?.poznamka, cudzi].filter(Boolean).join(" "),
          inboxMessageId: zaznam?.id ?? null,
          cezRozdelovac: !!smer?.rozdelovac,
          hash,
        });
        vytvorene.push(n.id);
        vysledky.set(priloha.id, "vytvoreny");
      } catch (e: any) {
        if (dupl.jeDuplicitnySubor(e)) {
          poznamky.push(`${meno}: ${dupl.textDuplicity(e.duplicita)}, preskočené`);
          duplicitnych++;
          vysledky.set(priloha.id, "duplicita");
        } else {
          poznamky.push(`${meno}: zápis zlyhal (${String(e?.message ?? e).slice(0, 120)})`);
          vysledky.set(priloha.id, "chyba");
        }
      }
    }

    if (podpisy > 0) {
      // Slovenčina má tri tvary — „1 príloh" vyzerá ako chyba.
      const tvar =
        podpisy === 1 ? "príloha vyzerá" : podpisy < 5 ? "prílohy vyzerajú" : "príloh vyzerá";
      poznamky.push(
        `${podpisy} ${tvar} ako podpis alebo logo — nespracovali sme ju`.replace(
          "sme ju",
          podpisy === 1 ? "sme ju" : "sme ich",
        ),
      );
    }
    if (vytvorene.length) {
      poznamky.unshift(
        vytvorene.length === 1
          ? "Doklad čaká v Nespracovaných"
          : `${vytvorene.length} dokladov čaká v Nespracovaných`,
      );
    }
    const spolu = vytvorene.length;
    // Nič nové, lebo všetko už vo Fakteri je — nie je to chyba.
    const stavMailu = spolu ? "hotovo" : duplicitnych ? "duplicita" : "chyba";
    await doprav(
      stavMailu,
      poznamky.join("; ") || null,
      doklady.length,
      [],
      [],
      vytvorene,
    );
    /*
      Mail nad limit: odosielateľ dostane jednu odpoveď, čo sa spracovalo a čo
      má poslať znova (a po 20 h pripomienku — `mail-limit.server.ts`). Len pri
      priamej adrese firmy; rozdeľovač a ručné priradenie volajú túto funkciu
      za každú firmu zvlášť a odpovedali by viackrát.
    */
    const zaznamL = zaznamLimitu(plan, odosielatel, vysledky);
    if (zaznamL && !smer && zaznam?.id) {
      const { odpovedzNaLimit } = await import("./mail-limit.server");
      await odpovedzNaLimit({
        supabaseAdmin,
        zaznamId: zaznam.id,
        companyId: adresaFirmy.company_id,
        providerEmailId: mail.email_id,
        odosielatel,
        predmet,
        hlavicky: hlavickyMailu,
        adresaPrijmu: celaAdresa(localPart, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)),
        zaznam: zaznamL,
      });
    }
    return {
      stav: stavMailu,
      vytvorenych: spolu,
      detail: poznamky.join("; ") || undefined,
    };
  } catch (e: any) {
    const detail = String(e?.message ?? e).slice(0, 300);
    console.error("[mail-prijem] spracovanie zlyhalo:", detail);
    await doprav("chyba", detail, 0, []);
    return { stav: "chyba", vytvorenych: 0, detail };
  }
}

export { PODOMENA_DOKLADOV };
