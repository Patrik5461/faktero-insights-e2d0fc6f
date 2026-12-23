import { vsetkoAkoData, vsetkyRiadky } from "./strankovanie";
import { sadzbyKrajiny, zoradPodlaSadzby } from "./vat-rates";
import { riadkySoZlavou } from "./zlavy";
import { prepocitajPolozku, sumySamofaktury, zapocitatelna } from "./samofakturacia";
import { rozpisPrijatej } from "./prijate-do-pohody";
import { TYPY_PRIJATYCH_S_DPH, VYTKA_DVOJITA_DPH_ZALOHY, dvojitaDphZalohy } from "./prijaty-danovy-doklad";
import { ideDoPriznania } from "./rozpis-dph-kontrola";
/**
 * Doklady za zdaňovacie obdobie pre výkazy k DPH.
 *
 * Zbiera sa tu len to, čo výkazy potrebujú, a prekladá sa to na tvar z
 * `dph-vykazy.ts`. Doklad v cudzej mene sa nezamlčí — do výkazu by vošiel
 * v cudzej sume, čo je horšie než chýbajúci riadok, takže sa vypíše ako výtka.
 */

import {
  hraniceObdobia,
  odvodRezimPrijatej,
  jeCudziaDph,
  riadokZoSum,
  type Obdobie,
  type PrijataFaktura,
  type PrijatyDoklad,
  type SadzbovyRiadok,
  type Vstup,
  type Vytka,
  type VystavenaFaktura,
  odpocitajZdanenuZalohu,
  kvVystavenej,
  preneseniePrijatej,
  VYTKA_PLATITEL_BEZ_DPH,
  VYTKA_PRENESENIE_KV_X,
  VYTKA_VLASTNA_FAKTURA,
  VYTKA_ROZPIS_NESEDI,
} from "./dph-vykazy";
import { domacaMena, domacejZaJednotku, krajinaKurzu, nastavenieKurzuDe, type KrajinaKurzu } from "./kurzy";
import {
  denKurzuDokladu,
  doDomacej,
  jeCudziaMena,
  textBezKurzu,
  textDoplnenehoKurzu,
  ulozenyKurzDoveryhodny,
  ulozenyKurzMozny,
  vyberKurzVykazu,
  kurzZRiadkov,
  type DovodBezKurzu,
  type KurzVykazu,
  type OficialnyKurz,
} from "./kurz-vykazu";
import type { NastavenieKurzuDe, ZdrojKurzu } from "./kurzy";
import { riadkyZalohyVDomacej } from "./dph-vykazy";
import { dodavatelJeFirma } from "./auto-uctovanie";
import { KV_PREDVOLENE, kvSPredvolenym } from "./kv-clenenie";
import { clenenieDphPrijateho, odberatelPodnikatel } from "./kv-urcenie";
import { jeNezahrnovat } from "./uctovanie-agenda";
import { jeTuzemskePdp } from "./pohoda-kontrola";
import { jeZnamaSadzba, krajinaDane } from "./vat-rates";

/** Schémy registrácie bez nároku na odpočet a bez kontrolného výkazu. */
const REGISTROVANE_SCHEMY = ["sk_7", "sk_7a", "cz_identifikovana"];
import { denDaneVystavenej, denOdpoctuPrijatej } from "./dph-prehlad";
import { denPlatitelstva, mimoObdobiaPlatitelstva, type FirmaDph } from "./dph-rezim";

/** Vystavená faktúra s DPH z obdobia pred registráciou (spätná registrácia, `vat_payer_od`). */
export const VYTKA_VYSTAVENA_MIMO_PLATITELSTVA =
  "Faktúra má DUZP mimo obdobia, keď bola firma platiteľom DPH (Nastavenia → Firma → Platiteľ DPH od/do), ale nesie DPH — do výkazu nešla. Skontrolujte ju a prípadne opravte.";
/** Prijatý doklad s odpočtom z obdobia pred registráciou. */
export const VYTKA_PRIJATA_MIMO_PLATITELSTVA =
  "Doklad má DUZP pred dňom, od ktorého je firma platiteľom DPH — DPH z neho sa vo výkaze neodpočítava. Ak máte nárok na odpočet pri registrácii, uplatnite ho ručne.";

/**
 * Riadky dokladu bez riadkov rozúčtovania s členením „nezahrnovať do
 * priznania“ (PN) — tie nejdú ani do priznania, ani do KV (ako v Pohode).
 * Odčíta sa po sadzbách; znamienko sa riadi riadkom (dobropis je záporný).
 */
export function bezNezahrnovanych(
  riadky: SadzbovyRiadok[],
  pn: { sadzba: number; zaklad: number; dph: number }[],
): SadzbovyRiadok[] {
  if (!pn.length) return riadky;
  const out = riadky.map((r) => ({ ...r }));
  for (const x of pn) {
    const r = out.find((y) => Math.round(y.sadzba) === Math.round(x.sadzba)) ?? out[0];
    if (!r) continue;
    const zn = r.zaklad < 0 || r.dan < 0 ? -1 : 1;
    r.zaklad = Math.round((r.zaklad - zn * Math.abs(x.zaklad)) * 100) / 100;
    r.dan = Math.round((r.dan - zn * Math.abs(x.dph)) * 100) / 100;
  }
  return out.filter((r) => Math.abs(r.zaklad) >= 0.005 || Math.abs(r.dan) >= 0.005);
}

type Klient = {
  from: (t: string) => any;
};

/** Stavy, v ktorých doklad ešte nie je vystavený alebo už je zrušený. */
const NEPLATNE_STAVY = ["draft", "cancelled"];

/** Kategórie rozpisu, ktorými človek rozhodol, že doklad je bez dane oprávnene. */
const ROZHODNUTE_BEZ_DANE = ["exempt", "out_of_scope"];

/**
 * Členenie DPH prijatej faktúry nastavil človek (nie automatika): uložené na
 * doklade so zdrojom „rucne“ alebo bez zdroja (staršie doklady), prípadne
 * z kategórie či predvolené firmy. Len „auto“ uložené na doklade je odhad.
 */
function clenenieRucne(p: { pohoda_clenenie_dph?: unknown; clenenie_zdroj?: unknown }): boolean {
  if (!String(p.pohoda_clenenie_dph ?? "").trim()) return true;
  return p.clenenie_zdroj !== "auto";
}

function riadkyZPoloziek(
  polozky: {
    vat_rate: number | null;
    subtotal?: number | null;
    total?: number | null;
    quantity?: number | null;
    unit_price?: number | null;
    vat_amount?: number | string | null;
  }[],
): SadzbovyRiadok[] {
  const mapa = new Map<number, SadzbovyRiadok>();
  for (const p of polozky) {
    const sadzba = Number(p.vat_rate ?? 0);
    const zaklad =
      p.subtotal != null ? Number(p.subtotal) : Number(p.quantity ?? 0) * Number(p.unit_price ?? 0);
    /*
      DPH položky, ako je uložená na faktúre (zaokrúhlená pri vystavení) — výkaz
      musí sedieť s dokladom. Prepočet základ × sadzba dal o cent inú daň
      (BÝVAJLEPŠIE DDP20260001: 1 495,93 na faktúre, 1 495,94 vo výkaze).
      Uložená suma, ktorá sa od prepočtu líši o viac než zaokrúhlenie, je
      podozrivá — vtedy platí prepočet.
    */
    const vypocet = (zaklad * sadzba) / 100;
    const ulozena = p.vat_amount == null || p.vat_amount === "" ? NaN : Number(p.vat_amount);
    const dan = Number.isFinite(ulozena) && Math.abs(ulozena - vypocet) <= 0.011 ? ulozena : vypocet;
    const s = mapa.get(sadzba) ?? { sadzba, zaklad: 0, dan: 0 };
    s.zaklad += zaklad;
    s.dan += dan;
    mapa.set(sadzba, s);
  }
  return zoradPodlaSadzby([...mapa.values()], "sadzba").map((s) => ({
    sadzba: s.sadzba,
    zaklad: Math.round(s.zaklad * 100) / 100,
    dan: Math.round(s.dan * 100) / 100,
  }));
}

/** Voľby načítania — dnes ich používa len nemecká UStVA. */
export type MoznostiVstupu = {
  /**
   * Ist-Versteuerung (§ 20 UStG): zdaniteľné riadky vystavených faktúr idú do
   * obdobia podľa prijatých platieb, pomerne pri čiastočnej úhrade. Pozri `ust-ist.ts`.
   */
  ist?: boolean;
  /** Výtka pri platbe na zálohovú faktúru bez dokladu k prijatej platbe (Mindest-Ist). */
  kontrolaZaloh?: boolean;
  /**
   * Oficiálny kurz pre doklad v cudzej mene bez prepočtu (testy ho podvrhnú;
   * predvolene `kurzPreDoklad` — SK ECB zo dňa pred dodaním, CZ ČNB).
   */
  oficialnyKurz?: (mena: string, den: string) => Promise<OficialnyKurz>;
  /**
   * Spoločná pamäť kurzov (`mena|deň`) pre viac volaní za sebou — štvrťročné
   * kontrolné hlásenie volá výkaz za štvrťrok aj po mesiacoch.
   */
  pamatKurzov?: PamatKurzov;
};

export async function nacitajVstup(
  supabase: Klient,
  companyId: string,
  obdobie: Obdobie,
  moznosti: MoznostiVstupu = {},
): Promise<{ vstup: Vstup; vytky: Vytka[] }> {
  const { od, do: doDna } = hraniceObdobia(obdobie);
  const vytky: Vytka[] = [];

  const [fakturyRes, prijateRes, dokladyRes] = await Promise.all([
    vsetkoAkoData((zac, kon) =>
      supabase
        .from("invoices")
        .select(
          "id, invoice_number, type, status, issue_date, delivery_date, datum_dph, paid_at, total, currency, customer_ic_dph, customer_dic, customer_ico, customer_country, customer_name, pohoda_clenenie_dph, reverse_charge, reverse_charge_type, eu_plnenie, oss, oss_country, opravuje_fakturu_id, advance_invoice_id, discount_total, subtotal, vat_total, subtotal_eur, vat_total_eur, exchange_rate, exchange_rate_source, import_source, oprava_25a, kv_clenenie, invoice_items(vat_rate, subtotal, vat_amount, quantity, unit_price, prenesenie, kv_clenenie)",
        )
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("id")
        .range(zac, kon),
    ),
    vsetkoAkoData((zac, kon) =>
      supabase
        .from("purchase_invoices")
        .select(
          "id, type, advance_invoice_id, advance_amount, invoice_number, supplier_name, supplier_ic_dph, supplier_dic, supplier_ico, issue_date, delivery_date, received_date, datum_dph, currency, dph_rezim, reverse_charge, odpocet, opravuje_cislo, amount_without_vat, vat_amount, amount_without_vat_eur, vat_amount_eur, exchange_rate, exchange_rate_source, source, items, vat_breakdown, samofakturacia, samofakturacia_stav, discount_total, due_date, povodna_splatnost, status, payment_date, kv_clenenie, kv_zdroj, pohoda_predkontacia, pohoda_clenenie_dph, clenenie_zdroj, category, rozuctovanie, amount_total, vehicle_id, odberatel_nesedi, na_kontrolu_at, na_kontrolu_dovod, efaktura_schvalenie",
        )
        .eq("company_id", companyId)
        /*
          Prijatá zálohová faktúra nie je daňový doklad — daň z nej odpočítať
          nemožno, tú prinesie až ostrá faktúra od dodávateľa alebo daňový
          doklad k prijatej platbe (`advance_payment`), ktorý sa odpočítava
          ako faktúra: v období dňa platby (DUZP), najskôr dňom prijatia.
        */
        .in("type", [...TYPY_PRIJATYCH_S_DPH])
        .is("deleted_at", null)
        .order("id")
        .range(zac, kon),
    ),
    vsetkoAkoData((zac, kon) =>
      supabase
        .from("expense_documents")
        .select(
          "id, document_number, supplier_name, supplier_ic_dph, issue_date, currency, exchange_rate, exchange_rate_source, status, vat_rate, net_amount, vat_amount, vat_breakdown, odpocet, kv_clenenie, pohoda_predkontacia, pohoda_clenenie_dph, category, items, rozuctovanie, total_amount, vehicle_id, na_kontrolu_at, na_kontrolu_dovod",
        )
        .eq("company_id", companyId)
        .order("id")
        .range(zac, kon),
    ),
  ]);

  /*
    Účtovanie pomerom (napr. auto 50/50): podiel odpočítateľnej DPH sa berie
    z predkontácie dokladu — vlastnej, podľa kategórie alebo predvolenej.
  */
  const { pomeryPredkontacii, kodyPodlaKategorie } = await import("./predkontacie.server");
  const { riadkyDokladu, podielOdpoctuRiadkov, rozpisBlocku, jeRozuctovane } = await import("./rozuctovanie");
  const [pomery, podlaKat, { data: firmaKody }] = await Promise.all([
    pomeryPredkontacii(supabase, companyId),
    kodyPodlaKategorie(supabase, companyId),
    supabase
      .from("companies")
      .select(
        "pohoda_predkontacia_prijata, pohoda_predkontacia_doklady, pohoda_clenenie_dph_prijata, pohoda_clenenie_dph_doklady, country, kv_clenenie_faktura, kv_clenenie_prijata, kv_clenenie_doklady, vat_scheme, vat_payer, vat_payer_od, vat_payer_do, ic_dph, ico, kurz_de_zdroj",
      )
      .eq("id", companyId)
      .maybeSingle(),
  ]);
  /*
    Vozidlo s odpočtom DPH 50 % (osobné auto aj na súkromné účely, § 85n
    zákona o DPH): bez výslovného rozúčtovania sa odpočíta len polovica.
  */
  const { odpocetVozidielFirmy } = await import("./vozidlo-odpocet.server");
  const { odpocetDokladu } = await import("./vozidlo-odpocet");
  const vozidla = await odpocetVozidielFirmy(supabase, companyId, pomery);
  // Do výkazu ide domáca mena firmy (SK eurá, CZ koruny); cudzia je všetko ostatné.
  const domaca = domacaMena((firmaKody as any)?.country);
  /*
    Doklad v cudzej mene bez uloženého prepočtu (prenos z Doklada nevyplnil
    `*_eur`, kurz chýba alebo je zástupná 1, česká firma má kurz v opačnom
    zápise) — audit 20. 12. 2026: výkaz bral 23 000 Kč ako 23 000 €. Výkaz si
    ho prepočíta sám kurzom podľa pravidiel (SK ECB zo dňa pred dodaním, CZ
    ČNB v deň plnenia) a ozve sa výtkou; bez kurzu doklad do výkazu nejde.
  */
  /*
    Ktoré zálohy si ktorá faktúra odpočítala. Väzba je vo vlastnej tabuľke,
    lebo faktúra ich môže mať viac; starší stĺpec ostáva len pre doklad k
    prijatej platbe.
  */
  const { data: odpoctyRiadky } = await vsetkoAkoData((zac, kon) =>
    supabase
      .from("invoice_advances")
      .select("invoice_id, advance_invoice_id")
      .eq("company_id", companyId)
      .order("id")
      .range(zac, kon),
  );
  const odpoctyFaktury = new Map<string, string[]>();
  for (const r of odpoctyRiadky ?? []) {
    const zoz = odpoctyFaktury.get(r.invoice_id) ?? [];
    zoz.push(r.advance_invoice_id);
    odpoctyFaktury.set(r.invoice_id, zoz);
  }
  const krajinaK = krajinaKurzu((firmaKody as any)?.country);
  // Nemecká firma: BMF / denný kurz ECB podľa jej voľby (ako `pravidloKurzuFirmy`).
  const nastavenieDeFirmy =
    krajinaDane((firmaKody as any)?.country) === "DE" ? nastavenieKurzuDe((firmaKody as any)?.kurz_de_zdroj) : null;
  const kurzyDokladov = await kurzyPreVykaz(
    krajinaK,
    nastavenieDeFirmy,
    { od, doDna },
    (fakturyRes.data ?? []) as any[],
    (prijateRes.data ?? []) as any[],
    (dokladyRes.data ?? []) as any[],
    odpoctyFaktury,
    moznosti.oficialnyKurz,
    moznosti.pamatKurzov,
  );
  /*
    Výtka o kurze patrí len k dokladu, ktorý do výkazu naozaj vošiel —
    zbiera sa tu a pridá sa po zostavení zoznamov (podľa čísla dokladu).
  */
  const cakajuceVytkyKurzu: { id: string; doklad: string; text: string }[] = [];
  /** Id dokladov, ktoré do výkazu vošli (pribudol za nimi záznam vo vystavených / prijatých). */
  const vosliId = new Set<string>();
  /*
    Osoba registrovaná podľa § 7 / § 7a (CZ identifikovaná osoba) nie je
    platiteľ: daň zo samozdanenia priznáva, ale odpočítať ju nemôže (poučenie
    k DPH2025, bod 3) a kontrolný výkaz nepodáva.
  */
  const registrovanaOsoba = REGISTROVANE_SCHEMY.includes(String((firmaKody as any)?.vat_scheme ?? ""));
  /*
    Spätná registrácia (`vat_payer_od`) a zrušenie registrácie (`vat_payer_do`):
    doklad s DUZP mimo obdobia platiteľstva je doklad neplatiteľa — vystavená
    faktúra do priznania ani KV nejde, z prijatej sa DPH neodpočíta. Bez
    vyplnených dátumov sa nič nemení (`mimoObdobiaPlatitelstva` vráti false).
  */
  const mimoPlatitelstva = (doklad: { delivery_date?: string | null; issue_date?: string | null }) =>
    mimoObdobiaPlatitelstva(firmaKody as FirmaDph, denPlatitelstva(doklad));
  const vytkaMimoPlatitelstva = (doklad: string, text: string) => vytky.push({ doklad, text });
  const krajinaFirmy = krajinaDane((firmaKody as any)?.country);
  /** Doklad čaká na kontrolu (napr. rozpis DPH) — výkaz ho nevyhodí, ale upozorní. */
  const vytkaNaKontrolu = (doklad: string, dovod: unknown) =>
    vytky.push({
      doklad,
      text: `Doklad čaká na kontrolu${String(dovod ?? "").trim() ? ` (${String(dovod).trim()})` : ""} — vo výkaze je so sumami, ako sú uložené. Skontrolujte ho pred podaním.`,
    });
  /** Sadzba, ktorá v krajine nikdy neplatila (16,82 %) — rozpis DPH treba doplniť. */
  const vytkaSadzby = (doklad: string, riadky: SadzbovyRiadok[]) => {
    const zla = riadky.find((r) => Math.abs(r.dan) >= 0.005 && !jeZnamaSadzba(r.sadzba, krajinaFirmy));
    if (zla) vytky.push({ doklad, text: VYTKA_ROZPIS_NESEDI.replace("{sadzba}", String(zla.sadzba).replace(".", ",")) });
  };

  /*
    Podiel odpočítateľnej DPH dokladu z jeho riadkov zaúčtovania — pomer
    predkontácie v hlavičke aj pri jednotlivých položkách (nafta 50/50 na
    bločku s bagetou), aj ručné rozúčtovanie.

    Členenie DPH „nezahrnovať do priznania“ (PN, UN) — to isté, čo ide do
    Pohody (`clenenieDphPrijateho`). Celý doklad s PN do odpočtu ani do KV
    nepatrí; pri rozúčtovanom doklade len riadky s PN. Vráti členenie hlavičky
    (null pri rozúčtovanom), riadky s PN a podiel odpočtu zo zvyšku.
  */
  const rozborPrijateho = (
    doklad: any,
    rozpis: { sadzba: number; zaklad: number; dph: number }[],
    kod: unknown,
    blocek: boolean,
  ) => {
    const clenenie = clenenieDphPrijateho({
      vlastne: doklad.pohoda_clenenie_dph,
      podlaKategorie: podlaKat[String(doklad.category ?? "")]?.clenenie,
      blocek,
      predvoleneDoklady: (firmaKody as any)?.pohoda_clenenie_dph_doklady,
      predvolenePrijata: (firmaKody as any)?.pohoda_clenenie_dph_prijata,
    });
    const k = String(kod ?? "").trim() || null;
    const r = riadkyDokladu(doklad, rozpis, k, clenenie, pomery, odpocetDokladu(doklad, vozidla));
    const rozuctovany = jeRozuctovane(r);
    const pn = rozuctovany ? r.filter((x) => jeNezahrnovat(x.clenenie)) : [];
    const zvysok = rozuctovany ? r.filter((x) => !jeNezahrnovat(x.clenenie)) : r;
    const v = podielOdpoctuRiadkov(zvysok);
    return {
      clenenie: rozuctovany ? null : clenenie,
      nezahrnovat: !rozuctovany && jeNezahrnovat(clenenie),
      pn,
      podiel: v === 1 ? undefined : v,
    };
  };

  const vDobe = (d: string | null | undefined) => {
    const s = String(d ?? "");
    return s >= od && s <= doDna;
  };

  const cisla = new Map<string, string>();
  for (const f of fakturyRes.data ?? []) cisla.set(f.id, f.invoice_number);

  /*
    Zálohy, ktoré už boli zdanené dokladom k prijatej platbe. Doklad býva z
    iného obdobia než vyúčtovanie, preto sa mapa stavia zo všetkých faktúr
    firmy, nie len z tých v období.
  */

  /*
    Úhrady vystavených faktúr — len keď ich treba (Ist-Versteuerung, kontrola
    záloh). Načítajú sa všetky, lebo pri Ist rozhoduje aj to, koľko bolo
    zaplatené pred obdobím (preplatok sa nezdaní dvakrát).
  */
  const { platbyFaktury, podielUhradyVObdobi, riadkyPodielom, uhradeneDo } = await import("./ust-ist");
  const platbyPodlaFaktury = new Map<string, { suma: number; datum: string }[]>();
  if (moznosti.ist || moznosti.kontrolaZaloh) {
    const { data: platbyRiadky } = await vsetkoAkoData((zac, kon) =>
      supabase
        .from("payments")
        .select("id, invoice_id, amount, paid_at")
        .eq("company_id", companyId)
        .order("id")
        .range(zac, kon),
    );
    for (const p of (platbyRiadky ?? []) as any[]) {
      if (!p.invoice_id || !p.paid_at) continue;
      const zoz = platbyPodlaFaktury.get(p.invoice_id) ?? [];
      zoz.push({ suma: Number(p.amount ?? 0), datum: String(p.paid_at).slice(0, 10) });
      platbyPodlaFaktury.set(p.invoice_id, zoz);
    }
  }
  const platbyF = (f: any) => platbyFaktury(f, platbyPodlaFaktury.get(f.id) ?? []);
  const fakturaPodlaId = new Map<string, any>();
  for (const f of (fakturyRes.data ?? []) as any[]) fakturaPodlaId.set(f.id, f);

  const zdaneneZalohy = new Map<string, SadzbovyRiadok[]>();
  /** Zdanené zálohy v cudzej mene bez kurzu — ich odpočet sa vynechá a ozve sa ku konečnej faktúre. */
  const zalohyBezKurzu = new Map<string, string>();
  for (const f0 of (fakturyRes.data ?? []) as any[]) {
    if (f0.type !== "advance_payment" || !f0.advance_invoice_id) continue;
    const f = sKurzomVykazu(kurzyDokladov, "invoices", f0);
    const cudziaZ = Boolean(f.currency && f.currency !== domaca);
    const zaJednu = cudziaZ ? domacejZaJednotku(f.exchange_rate, (firmaKody as any)?.country) : 1;
    if (!(zaJednu > 0)) {
      zalohyBezKurzu.set(f.advance_invoice_id, String(f.invoice_number ?? "záloha"));
      continue;
    }
    zdaneneZalohy.set(
      f.advance_invoice_id,
      riadkyZalohyVDomacej(riadkyZPoloziek(riadkySoZlavou(f.invoice_items ?? [], f.discount_total)), zaJednu),
    );
  }

  const vystavene: VystavenaFaktura[] = [];
  let predoslaF: { id: string; pocet: number } | null = null;
  for (const f0 of (fakturyRes.data ?? []) as any[]) {
    // Predošlá faktúra pridala záznam do výkazu → vošla (výtka o kurze k nej platí).
    if (predoslaF && vystavene.length > predoslaF.pocet) vosliId.add(predoslaF.id);
    predoslaF = { id: `invoices:${f0.id}`, pocet: vystavene.length };
    // Kurz doplnený výkazom (riadok z databázy ostáva nezmenený).
    const f = sKurzomVykazu(kurzyDokladov, "invoices", f0);
    /*
      Opravná faktúra (dobropis, ťarchopis) patrí do obdobia, v ktorom bola
      vyhotovená (§ 25 ods. 1) — nie podľa dátumu dodania, ktorý môže niesť
      pôvodné plnenie z už podaného obdobia.
    */
    const opravna = f.type === "credit_note" || f.type === "debit_note" || Boolean(f.opravuje_fakturu_id);
    // Rovnaké pravidlo používa DPH prehľad (`dph-prehlad.ts`) — sumy musia sedieť.
    const den = denDaneVystavenej(f) ?? "";
    if (NEPLATNE_STAVY.includes(String(f.status))) continue;
    if (mimoPlatitelstva(f)) {
      if (vDobe(den) && Math.abs(Number(f.vat_total ?? 0)) >= 0.005)
        vytkaMimoPlatitelstva(String(f.invoice_number ?? "faktúra"), VYTKA_VYSTAVENA_MIMO_PLATITELSTVA);
      continue;
    }
    /*
      Mindest-Ist-Versteuerung (§ 13 Abs. 1 Nr. 1 Buchst. a S. 4 UStG): daň
      zo zálohy vzniká jej prijatím. Nesie ju doklad k prijatej platbe; keď
      na zálohovú faktúru prišli peniaze a doklad chýba, vo výkaze by daň chýbala.
    */
    if (moznosti.kontrolaZaloh && f.type === "proforma" && !zdaneneZalohy.has(f.id)) {
      if (platbyF(f).some((p) => vDobe(p.datum)))
        vytky.push({
          doklad: String(f.invoice_number),
          text: "Na zálohovú faktúru prišla v období platba, ale doklad k prijatej platbe k nej nie je. Daň zo zálohy vzniká už jej prijatím (§ 13 Abs. 1 Nr. 1 Buchst. a Satz 4 UStG) — vystavte doklad k prijatej platbe, inak v prehľade chýba.",
        });
      continue;
    }
    // Ist: ostrá faktúra a ťarchopis sa zdania podľa úhrad, nie podľa dodania.
    const podlaUhrad =
      Boolean(moznosti.ist) && (f.type === "regular" || f.type === "debit_note") && !f.oss;
    const soll = vDobe(den);
    if (!soll && !podlaUhrad) continue;
    // Mimo obdobia dodania a bez úhrady v období — pri Ist sem nepatrí.
    if (!soll && !platbyF(f).some((p) => vDobe(p.datum))) continue;
    /*
      Ist a opravná faktúra: keď pôvodná ešte nebola celá zaplatená, zníženie
      sa prejaví samo — zdaňuje sa len to, čo odberateľ naozaj zaplatí. Do
      výkazu ide len oprava už zaplatenej faktúry (vrátenie peňazí).
    */
    if (moznosti.ist && soll && f.type === "credit_note" && f.opravuje_fakturu_id) {
      const povodna = fakturaPodlaId.get(f.opravuje_fakturu_id);
      if (povodna) {
        const zaplatene = uhradeneDo(platbyF(povodna), String(f.issue_date || den));
        const suma = Number(povodna.total ?? 0);
        if (zaplatene < suma - 0.01) {
          if (zaplatene > 0.01)
            vytky.push({
              doklad: String(f.invoice_number),
              text: "Rechnungskorrektur k čiastočne zaplatenej faktúre pri Ist-Versteuerung — do prehľadu nevošla (zníženie sa prejaví na ďalších úhradách). Ak ste časť peňazí vracali, doplňte opravu ručne.",
            });
          continue;
        }
      }
    }
    /*
      Do výkazu patrí domáca mena. Keď je faktúra v cudzej mene, berú sa prepočítané
      sumy (SK kurz ECB zo dňa pred dodaním, CZ kurz ČNB) a riadky po sadzbách sa prepočítajú
      rovnakým pomerom — chýbajúci prepočet sa ozve, nezamlčí.
    */
    const cudzia = Boolean(f.currency && f.currency !== domaca);
    /*
      Zľava na doklad znižuje základ dane, ale v položkách nie je — do výkazu
      by inak išla vyššia daň, než faktúra pýta.
    */
    /*
      Zmiešaná faktúra: položky v prenesení daňovej povinnosti (bez celofaktúrového
      prenesenia) idú do výkazu ako samostatné plnenie v prenesení — v SK do KV
      A.2, v CZ do A.1 a ř. 25. Zľava na doklad sa rozdelí pomerom základov.
    */
    const vsetkyPolozky = (f.invoice_items ?? []) as any[];
    /*
      Členenie KV vystavenej faktúry (len SK — KV je slovenský výkaz): ručné na
      faktúre, inak predvolené firmy pri bežnej tuzemskej faktúre, inak
      automaticky (null). Rovnako ako v exporte do Pohody.
    */
    const slovenska = krajinaDane((firmaKody as any)?.country) === "SK";
    // Ručne zvolené na faktúre; predvolené firmy ide zvlášť (`kv-urcenie.ts` ho použije len pri bežnej faktúre).
    const kvHlavne: string | null = kvVystavenej(f.kv_clenenie);
    const kvPredvolene: string | null =
      f.type === "regular" || f.type === "advance_payment"
        ? kvVystavenej(kvSPredvolenym(null, "faktura", (firmaKody as any)?.kv_clenenie_faktura, slovenska))
        : null;
    const podnikatel = odberatelPodnikatel({
      icDph: f.customer_ic_dph,
      ico: f.customer_ico,
      dic: f.customer_dic,
    });
    const tuzemskePdpF = jeTuzemskePdp(f, firmaKody as any);
    // Čo by faktúra dostala automaticky — položka s rovnakým kódom sa neoddeľuje.
    const kvAuto = opravna
      ? podnikatel || tuzemskePdpF
        ? "C1"
        : "D2"
      : f.reverse_charge
        ? tuzemskePdpF
          ? "A2"
          : null
        : (kvPredvolene ?? (podnikatel ? "A1" : "D2"));
    const jePdpPolozka = (x: any) => !f.reverse_charge && Boolean(x.prenesenie);
    /*
      Položka s vlastným členením KV, ktoré sa líši od hlavičky (prenesená
      položka od A.2), ide do výkazu ako samostatný záznam s týmto členením.
    */
    const kvPolozky = (x: any): string | null => {
      const k = slovenska ? kvVystavenej(x.kv_clenenie) : null;
      if (!k) return null;
      if (jePdpPolozka(x)) return k === "A2" ? null : k;
      return k === (kvHlavne ?? kvAuto) ? null : k;
    };
    const pdpPolozky = vsetkyPolozky.filter((x) => jePdpPolozka(x) && !kvPolozky(x));
    const vlastneKv = new Map<string, { pdp: boolean; kv: string; polozky: any[] }>();
    for (const x of vsetkyPolozky) {
      const k = kvPolozky(x);
      if (!k) continue;
      const kluc = `${jePdpPolozka(x) ? "pdp" : "bez"}:${k}`;
      const g = vlastneKv.get(kluc) ?? { pdp: jePdpPolozka(x), kv: k, polozky: [] };
      g.polozky.push(x);
      vlastneKv.set(kluc, g);
    }
    const hlavnePolozky = vsetkyPolozky.filter((x) => !jePdpPolozka(x) && !kvPolozky(x));
    const zakladPoloziek = (xs: any[]) =>
      xs.reduce((a, x) => a + (x.subtotal != null ? Number(x.subtotal) : Number(x.quantity ?? 0) * Number(x.unit_price ?? 0)), 0);
    const zlavaSpolu = Number(f.discount_total ?? 0);
    const zakladVsetko = zakladPoloziek(vsetkyPolozky);
    const zlavaCasti = (xs: any[]) =>
      zakladVsetko && xs.length ? (zlavaSpolu * zakladPoloziek(xs)) / zakladVsetko : 0;
    const zlavaPdp = zlavaCasti(pdpPolozky);
    const zlavyVlastne = [...vlastneKv.values()].map((g) => zlavaCasti(g.polozky));
    const zlavaVlastneSpolu = zlavyVlastne.reduce((a, z) => a + z, 0);
    const oddelene = pdpPolozky.length > 0 || vlastneKv.size > 0;
    const vDomacej = (riadkyX: SadzbovyRiadok[]): SadzbovyRiadok[] => {
      if (!cudzia) return riadkyX;
      // Kurz je v zápise banky krajiny firmy (SK ECB, CZ ČNB).
      const zaJednu = domacejZaJednotku(f.exchange_rate, (firmaKody as any)?.country);
      if (!(zaJednu > 0)) return riadkyX;
      return riadkyX.map((r) => ({
        sadzba: r.sadzba,
        zaklad: Math.round(r.zaklad * zaJednu * 100) / 100,
        dan: Math.round(r.dan * zaJednu * 100) / 100,
      }));
    };
    let riadky = vDomacej(
      riadkyZPoloziek(
        riadkySoZlavou(
          oddelene ? hlavnePolozky : vsetkyPolozky,
          oddelene ? zlavaSpolu - zlavaPdp - zlavaVlastneSpolu : f.discount_total,
        ),
      ),
    );
    const riadkyPdp = pdpPolozky.length ? vDomacej(riadkyZPoloziek(riadkySoZlavou(pdpPolozky, zlavaPdp))) : [];
    const riadkyVlastne = [...vlastneKv.values()].map((g, i) => ({
      ...g,
      riadky: vDomacej(riadkyZPoloziek(riadkySoZlavou(g.polozky, zlavyVlastne[i]))),
    }));
    /*
      Bez kurzu faktúra do výkazu nejde — suma v cudzej mene by ho skreslila
      (audit 20. 12. 2026). Kurz doplnený výkazom sa ohlási výtkou.
    */
    const vytkaKurzuF = vytkaKurzu(kurzyDokladov, `invoices:${f.id}`, krajinaK, nastavenieDeFirmy === "bmf");
    if (cudzia && !(domacejZaJednotku(f.exchange_rate, (firmaKody as any)?.country) > 0)) {
      vytky.push({
        doklad: f.invoice_number,
        text:
          vytkaKurzuF?.text ??
          `Faktúra je v mene ${f.currency} a chýba jej prepočet kurzom — do výkazu nevošla. Otvorte ju a uložte znova, alebo sumu do výkazu doplňte ručne.`,
      });
      continue;
    }
    if (vytkaKurzuF)
      cakajuceVytkyKurzu.push({ id: `invoices:${f.id}`, doklad: String(f.invoice_number ?? "faktúra"), text: vytkaKurzuF.text });
    /*
      Vyúčtovanie zálohy, z ktorej sa už daň priznala: do výkazu ide len
      rozdiel, inak by tá istá daň prešla dvakrát.
    */
    if (f.type === "regular") {
      for (const idZalohy of odpoctyFaktury.get(f.id) ?? []) {
        // Záloha bez kurzu nevošla ani do výkazu svojho obdobia — výtka, keď faktúra do výkazu vojde.
        if (zalohyBezKurzu.has(idZalohy))
          cakajuceVytkyKurzu.push({
            id: `invoices:${f.id}`,
            doklad: String(f.invoice_number ?? "faktúra"),
            text: `Odpočet zdanenej zálohy ${zalohyBezKurzu.get(idZalohy)} sa vynechal — záloha je v cudzej mene bez kurzu a do výkazu nevošla ani ona. Doplňte kurz zálohy a skontrolujte obdobie zálohy aj tejto faktúry.`,
          });
        const zaloha = zdaneneZalohy.get(idZalohy);
        if (zaloha?.length) riadky = odpocitajZdanenuZalohu(riadky, zaloha);
      }
    }

    const zaznam = (r: SadzbovyRiadok[]): VystavenaFaktura => ({
      cislo: String(f.invoice_number),
      typ: String(f.type),
      datumDodania: String(den),
      odberatelIcDph: f.customer_ic_dph,
      odberatelDic: f.customer_dic,
      odberatelIco: f.customer_ico,
      odberatelNazov: f.customer_name,
      prenosDane: Boolean(f.reverse_charge),
      prenosTyp: f.reverse_charge_type,
      tuzemskePdp: tuzemskePdpF,
      clenenieDph: f.pohoda_clenenie_dph,
      kvPredvolene,
      euPlnenie: f.eu_plnenie,
      oss: Boolean(f.oss),
      ossStat: f.oss_country,
      opravujeCislo: f.opravuje_fakturu_id ? (cisla.get(f.opravuje_fakturu_id) ?? null) : null,
      oprava25a: Boolean(f.oprava_25a),
      riadky: r,
      kv: kvHlavne,
    });
    if (podlaUhrad) {
      /*
        Ist (§ 20 UStG): riadky s daňou idú do obdobia podľa úhrad, pomerom
        zaplatenej hrubej sumy (platba je v mene faktúry, prepočíta sa rovnakým
        kurzom ako riadky). Prenesenie a nulové riadky ostávajú podľa dodania.
      */
      const zaJednu = cudzia ? domacejZaJednotku(f.exchange_rate, (firmaKody as any)?.country) : 1;
      const hruba = [...riadky, ...riadkyPdp].reduce((a, r) => a + r.zaklad + r.dan, 0);
      const podielObdobia = podielUhradyVObdobi(
        platbyF(f).map((p) => ({ suma: p.suma * (zaJednu > 0 ? zaJednu : 1), datum: p.datum })),
        Math.round(hruba * 100) / 100,
        od,
        doDna,
      );
      const sDanou = f.reverse_charge ? [] : riadky.filter((r) => Number(r.sadzba) > 0);
      const bezDane = f.reverse_charge ? riadky : riadky.filter((r) => !(Number(r.sadzba) > 0));
      if (soll && bezDane.length) vystavene.push(zaznam(bezDane));
      if (podielObdobia > 0 && sDanou.length) vystavene.push(zaznam(riadkyPodielom(sDanou, podielObdobia)));
      if (!soll) continue;
    } else {
      vystavene.push(zaznam(riadky));
    }
    if (riadkyPdp.length) {
      vystavene.push({
        cislo: String(f.invoice_number),
        typ: String(f.type),
        datumDodania: String(den),
        odberatelIcDph: f.customer_ic_dph,
        odberatelDic: f.customer_dic,
        odberatelIco: f.customer_ico,
        odberatelNazov: f.customer_name,
        prenosDane: true,
        prenosTyp: "domestic_69",
        opravujeCislo: f.opravuje_fakturu_id ? (cisla.get(f.opravuje_fakturu_id) ?? null) : null,
        riadky: riadkyPdp,
      });
    }
    // Položky s vlastným členením KV — priznanie ich vidí rovnako ako doteraz, KV podľa ich kódu.
    for (const g of riadkyVlastne) {
      if (!g.riadky.length) continue;
      vystavene.push(
        g.pdp
          ? {
              ...zaznam(g.riadky),
              prenosDane: true,
              prenosTyp: "domestic_69",
              tuzemskePdp: true,
              euPlnenie: null,
              oss: false,
              ossStat: null,
              kv: g.kv,
            }
          : { ...zaznam(g.riadky), kv: g.kv },
      );
    }
  }

  const prijate: PrijataFaktura[] = [];
  /*
    Vyúčtovacia faktúra, ktorá zálohu so zaevidovaným daňovým dokladom
    k platbe odpočítala len zo sumy na úhradu (nezdanená záloha) — DPH zálohy
    by bola vo výkaze dvakrát. Zdanená záloha patrí do rozpisu DPH ako
    záporný riadok (`odpocet-zalohy-vytazenie.ts`).
  */
  const dvojitaDph = new Set(dvojitaDphZalohy((prijateRes.data ?? []) as any[]).map((x) => x.fakturaId));
  if (predoslaF && vystavene.length > predoslaF.pocet) vosliId.add(predoslaF.id);
  let predoslaP: { id: string; pocet: number } | null = null;
  for (const pDb of (prijateRes.data ?? []) as any[]) {
    if (predoslaP && prijate.length > predoslaP.pocet) vosliId.add(predoslaP.id);
    predoslaP = { id: `purchase_invoices:${pDb.id}`, pocet: prijate.length };
    // Prepočet doplnený výkazom (kópia — riadok z databázy ostáva nezmenený).
    const p0 = prijataSPrepoctom(kurzyDokladov, pDb);
    /*
      Koncept (draft) ešte nie je prijatý doklad a stornovaná faktúra už nie —
      do priznania ani KV nepatria, rovnako ako ich vynechá zoznam prijatých
      a export do Pohody (audit 7. 11. 2026: MaxiTicket 08/2026 mal v B.2
      štyri koncepty, 8392585681 dvakrát).
    */
    if (NEPLATNE_STAVY.includes(String(p0.status))) continue;
    /*
      Prenesenie bez príznaku: faktúra od dodávateľa bez dane, ktorú zaúčtovanie
      (členenie DPH PDsluz/DDsluz…, KV B1) označilo za plnenie, pri ktorom daň
      platí príjemca. Bez toho by išla ako „bez dane“ a samozdanenie (r. 09–10,
      odpočet r. 19, KV B.1) by z výkazu vypadlo. Ďalej sa s ňou zaobchádza ako
      s faktúrou s príznakom prenesenia (celá v prenesení, deň dodania).
    */
    const danP0 = Number(p0.vat_amount ?? 0);
    const clenenieP0 = clenenieDphPrijateho({
      vlastne: p0.pohoda_clenenie_dph,
      podlaKategorie: podlaKat[String(p0.category ?? "")]?.clenenie,
      blocek: false,
      predvolenePrijata: (firmaKody as any)?.pohoda_clenenie_dph_prijata,
    });
    const prenesenieZUctovania = preneseniePrijatej({ clenenieDph: clenenieP0, kv: p0.kv_clenenie });
    const odvodenePdp =
      !p0.dph_rezim &&
      !p0.reverse_charge &&
      !danP0 &&
      Number(p0.amount_without_vat ?? 0) !== 0 &&
      prenesenieZUctovania.pdp &&
      !jeCudziaDph(p0.supplier_ic_dph, danP0, String(krajinaFirmy));
    const p = odvodenePdp ? { ...p0, reverse_charge: true } : p0;
    /*
      Prijatý dobropis: odpočet sa opraví v období, v ktorom ho firma dostala
      (§ 53 ods. 2) — dátum prijatia, inak vyhotovenia.
    */
    const dobropisP = Boolean(p.opravuje_cislo) || Number(p.amount_total ?? 0) < 0;
    let den = denOdpoctuPrijatej(p) ?? "";
    /*
      Prenesená časť zmiešanej faktúry sa samozdaní v období dodania, tuzemská
      časť ide do odpočtu až v období prijatia (neskorší z DUZP a prijatia).
    */
    const denPrenesenej = denOdpoctuPrijatej({ ...p, dph_rezim: "samozdanenie" }) ?? "";
    if (!vDobe(den) && !vDobe(denPrenesenej)) continue;
    // DUZP pred registráciou (spätná registrácia) — firma bola neplatiteľ, odpočet nemá.
    const predRegistraciouP = mimoPlatitelstva(p);
    if (predRegistraciouP && p.odpocet !== false && Math.abs(Number(p.vat_amount ?? 0)) >= 0.005)
      vytkaMimoPlatitelstva(String(p.invoice_number ?? p.supplier_name ?? "prijatá faktúra"), VYTKA_PRIJATA_MIMO_PLATITELSTVA);
    /*
      Samofaktúra je daňový doklad až po odsúhlasení dodávateľom. Dovtedy sa
      z nej daň odpočítať nedá — pripomenie sa, aby sa na ňu nezabudlo.
    */
    if (!zapocitatelna(p)) {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "samofaktúra",
        text: "Samofaktúra ešte nie je odsúhlasená dodávateľom — do výkazu sa započíta až po odsúhlasení.",
      });
      continue;
    }
    /*
      Faktúra s iným odberateľom (uložená „aj tak“, nepotvrdená) nie je doklad
      tejto firmy — odpočet z nej by si firma uplatnila neoprávnene. Do výkazu
      ide až po potvrdení „Faktúra patrí tejto firme“.
    */
    if (p.odberatel_nesedi) {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: "Faktúra nepatrí tejto firme (odberateľ na doklade je iná firma) — do výkazu sa započíta až po potvrdení, že patrí tejto firme.",
      });
      continue;
    }
    /*
      eFaktúru odmietnutú dodávateľovi cez Peppol (FAK-689) firma neuznala —
      odpočet z nej nepatrí do výkazu; dodávateľ ju zruší dobropisom.
    */
    if (p.efaktura_schvalenie === "odmietnuta") {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: "eFaktúra je odmietnutá dodávateľovi — do výkazu sa nezapočíta. Keď príde dobropis k tejto faktúre, nezapočítajte ani ten.",
      });
      continue;
    }
    const vytkaKurzuP = vytkaKurzu(kurzyDokladov, `purchase_invoices:${p.id}`, krajinaK, nastavenieDeFirmy === "bmf");
    if (vytkaKurzuP?.bezKurzu) {
      vytky.push({ doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra", text: vytkaKurzuP.text });
      continue;
    }
    if (vytkaKurzuP)
      cakajuceVytkyKurzu.push({
        id: `purchase_invoices:${p.id}`,
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: vytkaKurzuP.text,
      });
    const cudziaP = Boolean(p.currency && p.currency !== domaca);
    const maPrepocet = p.vat_amount_eur != null || p.amount_without_vat_eur != null;
    if (cudziaP && !maPrepocet) {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: `Prijatá faktúra je v mene ${p.currency} a chýba jej prepočet kurzom ECB — do výkazu patria eurá.`,
      });
    }
    const dan = cudziaP && maPrepocet ? Number(p.vat_amount_eur ?? 0) : Number(p.vat_amount ?? 0);
    const zaklad =
      cudziaP && maPrepocet
        ? Number(p.amount_without_vat_eur ?? 0)
        : Number(p.amount_without_vat ?? 0);
    /*
      Zmiešaná faktúra (časť položiek v prenesení daňovej povinnosti, § 69
      ods. 12 — napr. roxor): prenesená časť sa samozdaní základnou sadzbou
      (r. 09/10, odpočet r. 19, KV B.1), zvyšok ide ako tuzemský nákup.
    */
    const rozpisP = cudziaP ? [] : rozpisPrijatej(p);
    const prenesene = rozpisP.filter((x) => x.pdp);
    /*
      Dobropis k prenesenej faktúre sa opravuje v období, keď ho firma dostala
      (§ 53 ods. 2), so záporným základom aj samozdanenou daňou (audit 8. 11.:
      predtým celý vypadol z priznania aj KV).
    */
    const denPrenesenejCasti = dobropisP ? den : denPrenesenej;
    if (prenesene.length && vDobe(denPrenesenejCasti)) {
      const zakladna = sadzbyKrajiny(krajinaDane((firmaKody as any)?.country), String(denPrenesenej))[0] ?? 23;
      if (p.kv_clenenie === "X")
        vytky.push({ doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra", text: VYTKA_PRENESENIE_KV_X });
      prijate.push({
        cislo: String(p.invoice_number ?? ""),
        dodavatelNazov: p.supplier_name,
        dodavatelIcDph: p.supplier_ic_dph,
        dodavatelDic: p.supplier_dic,
        datumDodania: String(denPrenesenejCasti),
        duzp: String(p.datum_dph || p.delivery_date || p.issue_date || denPrenesenejCasti),
        rezim: "samozdanenie",
        // PBsluz / KV B1-0 = prenesenie bez nároku na odpočet; registrovaná osoba nárok nemá.
        odpocet: p.odpocet !== false && !prenesenieZUctovania.bezNaroku && !registrovanaOsoba && !predRegistraciouP,
        opravujeCislo: p.opravuje_cislo ?? null,
        dobropis: dobropisP,
        riadky: prenesene.map((x) => {
          const s = Number(x.sadzba) > 0 ? Number(x.sadzba) : zakladna;
          return { sadzba: s, zaklad: x.zaklad, dan: Math.round(x.zaklad * s) / 100 };
        }),
        // „Nezahŕňať" (X) si človek zvolil vedome; inak prenesenie patrí do B.1.
        kv: p.kv_clenenie === "X" ? "X" : "B1",
      });
    }
    const tuzemske = prenesene.length
      ? rozpisP.filter((x: any) => !x.pdp && ideDoPriznania({ rate: x.sadzba, vat_category: x.vat_category }))
      : null;
    const domaciKod = String(krajinaDane((firmaKody as any)?.country));
    const rezimP =
      (p.dph_rezim as PrijataFaktura["rezim"]) ?? odvodRezimPrijatej(p.supplier_ic_dph, dan, domaciKod);
    if (!p.dph_rezim && jeCudziaDph(p.supplier_ic_dph, dan, domaciKod)) {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: `Faktúra od ${p.supplier_ic_dph} je s DPH iného štátu — do priznania nepatrí (vracia sa cez portál toho štátu). Ak ide o prenesenie, nastavte to na faktúre.`,
      });
    }
    // Celá prenesená faktúra už ide vyššie; druhý, prázdny záznam by KV zdvojil.
    if (tuzemske && !tuzemske.length) {
      if (p.na_kontrolu_at && vDobe(denPrenesenejCasti))
        vytkaNaKontrolu(p.invoice_number ?? p.supplier_name ?? "prijatá faktúra", p.na_kontrolu_dovod);
      continue;
    }
    // Samozdanenie odvodené z IČ DPH dodávateľa (služba z EÚ) ostáva na dni dodania.
    if (!tuzemske && (rezimP === "samozdanenie" || rezimP === "nadobudnutie") && !dobropisP) den = denPrenesenej;
    if (!vDobe(den)) continue;
    const rozbor = rozborPrijateho(
      p,
      rozpisPrijatej(p).map((x) => ({ sadzba: x.sadzba, zaklad: Math.abs(x.zaklad), dph: Math.abs(x.dph) })),
      p.pohoda_predkontacia || firmaKody?.pohoda_predkontacia_prijata,
      false,
    );
    if (rozbor.pn.length && cudziaP) {
      vytky.push({
        doklad: p.invoice_number ?? p.supplier_name ?? "prijatá faktúra",
        text: "Rozúčtovaná faktúra v cudzej mene má riadky s členením „nezahrnovať do priznania“ — do výkazu vošla celá, skontrolujte ju.",
      });
    }
    const predvolenaPrijata = String((firmaKody as any)?.kv_clenenie_prijata ?? "").trim();
    const riadkyP: SadzbovyRiadok[] = tuzemske
      ? tuzemske.map((x) => ({ sadzba: x.sadzba, zaklad: x.zaklad, dan: x.dph }))
      : rezimP === "samozdanenie" && !dan && zaklad
        ? // Faktúra v prenesení nesie nulovú daň; odberateľ ju samozdaní základnou sadzbou.
          (() => {
            const sz = sadzbyKrajiny(krajinaDane((firmaKody as any)?.country), String(den))[0] ?? 23;
            return [{ sadzba: sz, zaklad, dan: Math.round(zaklad * sz) / 100 }];
          })()
        : riadkyPrijatej(p, zaklad, dan, den, cudziaP);
    const cisloP = p.invoice_number ?? p.supplier_name ?? "prijatá faktúra";
    if (p.na_kontrolu_at) vytkaNaKontrolu(cisloP, p.na_kontrolu_dovod);
    if (dvojitaDph.has(String(p.id))) vytky.push({ doklad: cisloP, text: VYTKA_DVOJITA_DPH_ZALOHY });
    if (!cudziaP && rezimP === "tuzemsko") vytkaSadzby(cisloP, riadkyP);
    /*
      Faktúra od platiteľa bez dane, ktorú nič neoznačilo za prenesenie ani za
      oslobodené plnenie: ide ako „bez dane“, mimo priznania aj KV — ak bola
      v prenesení, samozdanenie by chýbalo. Výkaz to nevie rozhodnúť sám.
    */
    if (
      rezimP === "bez_dane" &&
      !dobropisP &&
      !p.dph_rezim &&
      !dan &&
      zaklad !== 0 &&
      String(p.supplier_ic_dph ?? "").replace(/\s/g, "").toUpperCase().startsWith(domaciKod) &&
      // „Nezahŕňať“ (PN, KV X) rozhodol človek; automatické PN/X nič nerozhodlo.
      !(rozbor.nezahrnovat && clenenieRucne(p)) &&
      !(String(p.kv_clenenie ?? "").trim().toUpperCase() === "X" && p.kv_zdroj !== "auto") &&
      riadkyP.length > 0 &&
      // „Na kontrolu“ (0 % bez dôvodu) nie je rozhodnutie — oslobodené či mimo DPH áno.
      !rozpisPrijatej(p).every((x: any) => ROZHODNUTE_BEZ_DANE.includes(String(x.vat_category ?? "")))
    )
      vytky.push({ doklad: cisloP, text: VYTKA_PLATITEL_BEZ_DPH });
    // Dodávateľ = samotná firma (BÝVAJLEPŠIE 2026006): z vlastnej faktúry sa DPH neodpočítava.
    if (
      dan !== 0 &&
      p.odpocet !== false &&
      dodavatelJeFirma(p, { ic_dph: (firmaKody as any)?.ic_dph, ico: (firmaKody as any)?.ico })
    )
      vytky.push({ doklad: cisloP, text: VYTKA_VLASTNA_FAKTURA });
    prijate.push({
      cislo: String(p.invoice_number ?? ""),
      dodavatelNazov: p.supplier_name,
      dodavatelIcDph: p.supplier_ic_dph,
      dodavatelDic: p.supplier_dic,
      datumDodania: String(den),
      // Výslovný dátum daňovej povinnosti (`datum_dph`) má prednosť pred DUZP.
      duzp: String(p.datum_dph || p.delivery_date || p.issue_date || den),
      rezim: rezimP,
      /*
        Členenie „nezahrnovať do priznania“ (PN) na tuzemskej faktúre: DPH
        ide do nákladu, odpočet ani KV B.2 z nej nie sú — ako v Pohode.
      */
      odpocet:
        p.odpocet !== false &&
        !(rozbor.nezahrnovat && rezimP === "tuzemsko") &&
        !registrovanaOsoba &&
        !predRegistraciouP,
      opravujeCislo: p.opravuje_cislo,
      dobropis: dobropisP,
      // Riadky rozúčtovania s PN do výkazu nejdú (sumy rozúčtovania sú v mene faktúry).
      riadky: cudziaP ? riadkyP : bezNezahrnovanych(riadkyP, rozbor.pn),
      kv: String(p.kv_clenenie ?? "").trim() || null,
      // Predvolené KV firmy použije `kv-urcenie.ts` len pri bežnej tuzemskej faktúre.
      kvPredvolene: KV_PREDVOLENE.prijata.kody.includes(predvolenaPrijata) ? predvolenaPrijata : null,
      clenenieDph: rozbor.clenenie,
      podielOdpoctu: rozbor.podiel,
    });
    if (!p.invoice_number) {
      vytky.push({
        doklad: p.supplier_name ?? "prijatá faktúra",
        text: "Prijatá faktúra nemá číslo — kontrolný výkaz ho vyžaduje.",
      });
    }
  }

  if (predoslaP && prijate.length > predoslaP.pocet) vosliId.add(predoslaP.id);
  const doklady: PrijatyDoklad[] = [];
  let nespracovanych = 0;
  for (const d of (dokladyRes.data ?? []) as any[]) {
    if (!vDobe(d.issue_date)) continue;
    const dan = Number(d.vat_amount ?? 0);
    if (dan === 0) continue;
    /*
      Nespracovaný doklad ešte nikto neskontroloval (sumy sú z čítania) — do
      odpočtu ide až po kontrole, rovnako ako do Pohody.
    */
    if (d.status === "new") {
      nespracovanych++;
      continue;
    }
    /*
      Bloček nemá uložené sumy v domácej mene — prepočíta sa kurzom bločku
      (`exchange_rate` v zápise banky krajiny), ktorý mu Faktero dopĺňa pri
      nahratí, alebo kurzom, ktorý doplnil výkaz. Bez kurzu do výkazu nejde
      (koruna za euro by ho skreslila).
    */
    let kurzBlocku = 1;
    let vytkaKurzuBlocku: string | null = null;
    if (d.currency && String(d.currency).toUpperCase() !== domaca) {
      const vytkaKurzuD = vytkaKurzu(kurzyDokladov, `expense_documents:${d.id}`, krajinaK, nastavenieDeFirmy === "bmf");
      const zaJednuD = jeCudziaMena(d.currency, krajinaK)
        ? domacejZaJednotku(sKurzomVykazu(kurzyDokladov, "expense_documents", d).exchange_rate, (firmaKody as any)?.country)
        : 0;
      if (!(zaJednuD > 0)) {
        vytky.push({
          doklad: d.document_number || d.supplier_name || "doklad",
          text:
            vytkaKurzuD?.text ??
            `Doklad je v mene ${d.currency} — do výkazu patrí ${domaca}. Odpočet z neho doplňte ručne prepočítaný kurzom.`,
        });
        continue;
      }
      if (vytkaKurzuD) vytkaKurzuBlocku = vytkaKurzuD.text;
      kurzBlocku = zaJednuD;
    }
    const rozpis = Array.isArray(d.vat_breakdown) ? d.vat_breakdown : null;
    // „Nie je predmetom DPH“ do odpočtu ani KV nejde.
    const riadkyVMene: SadzbovyRiadok[] = rozpis?.length
      ? rozpis
          .filter((r: any) => ideDoPriznania({ rate: r.sadzba ?? r.rate, vat_category: r.vat_category }))
          .map((r: any) => {
          // Rozpis z bločku nesie daň v `dph` — predtým sa čítalo len `vat`
          // a `dan`, takže bloček s rozpisom išiel do odpočtu s nulovou daňou.
          const riadok = riadokZoSum(
            Number(r.base ?? r.zaklad ?? 0),
            Number(r.dph ?? r.vat ?? r.dan ?? 0),
            d.issue_date,
          );
          /*
            Ručne potvrdená DPH (8. 12.) sa od základ × sadzba líši až o hornú
            hranicu (1,00 €) — pomer by pri malom základe trafil inú sadzbu
            (10 + 1,40 pri 5 % → „14 %“). Platí sadzba riadku, daň ostáva z dokladu.
          */
          const sadzba = Number(r.sadzba ?? r.rate);
          return r.dph_rucne === true && Number.isFinite(sadzba) && sadzba > 0 ? { ...riadok, sadzba } : riadok;
        })
      : [riadokZoSum(Number(d.net_amount ?? 0), dan, d.issue_date)];
    const riadky: SadzbovyRiadok[] =
      kurzBlocku === 1
        ? riadkyVMene
        : riadkyVMene.map((r) => ({ ...r, zaklad: doDomacej(r.zaklad, kurzBlocku), dan: doDomacej(r.dan, kurzBlocku) }));
    const rozbor = rozborPrijateho(
      d,
      rozpisBlocku(d),
      d.pohoda_predkontacia ||
        podlaKat[String(d.category ?? "")]?.predkontacia ||
        firmaKody?.pohoda_predkontacia_doklady ||
        firmaKody?.pohoda_predkontacia_prijata,
      true,
    );
    const predvolenyBlocek = String((firmaKody as any)?.kv_clenenie_doklady ?? "").trim();
    const cisloD = d.document_number || d.supplier_name || "doklad";
    if (d.na_kontrolu_at) vytkaNaKontrolu(cisloD, d.na_kontrolu_dovod);
    const predRegistraciouD = mimoPlatitelstva(d);
    // Ako pri prijatých faktúrach: výtka len pri bločku, ktorý DPH naozaj nesie.
    const blocekNesieDph = Math.abs(dan) >= 0.005 || riadky.some((r) => Math.abs(r.dan) >= 0.005);
    if (predRegistraciouD && d.odpocet !== false && blocekNesieDph)
      vytkaMimoPlatitelstva(cisloD, VYTKA_PRIJATA_MIMO_PLATITELSTVA);
    vytkaSadzby(cisloD, riadky);
    if (vytkaKurzuBlocku) vytky.push({ doklad: cisloD, text: vytkaKurzuBlocku });
    // Riadky s PN sú v mene bločku — odčítajú sa prepočítané tým istým kurzom.
    const pnBlocku =
      kurzBlocku === 1
        ? rozbor.pn
        : rozbor.pn.map((x) => ({ ...x, zaklad: doDomacej(x.zaklad, kurzBlocku), dph: doDomacej(x.dph, kurzBlocku) }));
    doklady.push({
      dodavatelNazov: d.supplier_name,
      dodavatelIcDph: d.supplier_ic_dph,
      // Bloček s členením „nezahrnovať do priznania“ (PN) sa neodpočíta — ako v Pohode.
      odpocet: d.odpocet !== false && !rozbor.nezahrnovat && !registrovanaOsoba && !predRegistraciouD,
      riadky: bezNezahrnovanych(riadky, pnBlocku),
      kv: String(d.kv_clenenie ?? "").trim() || null,
      kvPredvolene: KV_PREDVOLENE.doklady.kody.includes(predvolenyBlocek) ? predvolenyBlocek : null,
      clenenieDph: rozbor.clenenie,
      cislo: d.document_number,
      datum: d.issue_date,
      podielOdpoctu: rozbor.podiel,
    });
  }

  // Výtky o kurze len k dokladom, ktoré do výkazu vošli.
  for (const v of cakajuceVytkyKurzu) if (vosliId.has(v.id)) vytky.push({ doklad: v.doklad, text: v.text });

  if (nespracovanych) {
    vytky.push({
      doklad: "Bločky",
      text: `${nespracovanych} ${nespracovanych === 1 ? "doklad ešte nie je skontrolovaný" : nespracovanych < 5 ? "doklady ešte nie sú skontrolované" : "dokladov ešte nie je skontrolovaných"} — do odpočtu vojdú až po spracovaní.`,
    });
  }

  /*
    § 53b — povinná oprava odpočtu z prijatých faktúr nezaplatených ani na
    101. deň po splatnosti (a opätovný odpočet po neskoršej úhrade). Prechádzajú
    sa všetky prijaté faktúry, nie len tie s dodaním v období: oprava patrí do
    obdobia 101. dňa alebo úhrady.
  */
  const { data: firmaDph } = await supabase
    .from("companies")
    .select("dan_z_prijatej_platby")
    .eq("id", companyId)
    .maybeSingle();
  const { opravy53b } = await import("./dph-nezaplatene");
  const naKontrolu = ((prijateRes.data ?? []) as any[])
    .map((p) => prijataSPrepoctom(kurzyDokladov, p))
    // Lehota sa počíta od pôvodnej splatnosti — predĺženie dohodou ju neposúva.
    .filter(
      (p) =>
        !NEPLATNE_STAVY.includes(String(p.status)) &&
        zapocitatelna(p) &&
        // Cudzia mena bez prepočtu — v cudzej sume by oprava odpočtu skreslila výkaz.
        !(jeCudziaMena(p.currency, krajinaK) && p.vat_amount_eur == null && p.amount_without_vat_eur == null) &&
        (p.povodna_splatnost || p.due_date),
    )
    .map((p) => {
      const den = p.delivery_date || p.issue_date;
      const cudziaP = Boolean(p.currency && p.currency !== domaca);
      const maPrepocet = p.vat_amount_eur != null || p.amount_without_vat_eur != null;
      const dan = cudziaP && maPrepocet ? Number(p.vat_amount_eur ?? 0) : Number(p.vat_amount ?? 0);
      const zaklad =
        cudziaP && maPrepocet ? Number(p.amount_without_vat_eur ?? 0) : Number(p.amount_without_vat ?? 0);
      return {
        cislo: String(p.invoice_number ?? ""),
        dodavatelIcDph: p.supplier_ic_dph,
        rezim: ((p.dph_rezim as PrijataFaktura["rezim"]) ??
          odvodRezimPrijatej(p.supplier_ic_dph, dan, String(krajinaDane((firmaKody as any)?.country)))) as PrijataFaktura["rezim"],
        // Faktúra s PN sa neodpočítala, nie je teda čo opravovať podľa § 53b.
        odpocet:
          p.odpocet !== false &&
          !jeNezahrnovat(
            clenenieDphPrijateho({
              vlastne: p.pohoda_clenenie_dph,
              podlaKategorie: podlaKat[String(p.category ?? "")]?.clenenie,
              blocek: false,
              predvolenePrijata: (firmaKody as any)?.pohoda_clenenie_dph_prijata,
            }),
          ),
        dobropis: Boolean(p.opravuje_cislo) || zaklad < 0,
        splatnost: String(p.povodna_splatnost || p.due_date),
        zaplatenaDna: p.payment_date ? String(p.payment_date).slice(0, 10) : null,
        zaplatena: p.status === "paid",
        riadky: riadkyPrijatej(p, zaklad, dan, den, cudziaP),
      };
    });
  const opravy = opravy53b(naKontrolu, od, doDna, Boolean((firmaDph as any)?.dan_z_prijatej_platby));
  for (const o of opravy) {
    if (!o.dodavatelIcDph) {
      vytky.push({
        doklad: o.cislo,
        text: "Oprava odpočtu podľa § 53b: prijatá faktúra nemá IČ DPH dodávateľa — časť C.2 ho vyžaduje.",
      });
    }
  }

  return {
    vstup: {
      obdobie,
      vystavene,
      prijate,
      doklady,
      // Registrovaná osoba nič neodpočítala, nie je teda čo opravovať podľa § 53b.
      opravy53b: registrovanaOsoba ? [] : opravy,
      ...(registrovanaOsoba ? { registrovanaOsoba: true } : {}),
    },
    vytky,
  };
}

/**
 * Samofaktúru sme písali my, takže jej položky so sadzbami poznáme presne —
 * rozpíše sa po sadzbách. Ostatné prijaté faktúry majú len súčty, sadzba sa
 * z nich odhaduje.
 */
function riadkyPrijatej(
  p: any,
  zaklad: number,
  dan: number,
  den: string,
  cudziaMena: boolean,
): SadzbovyRiadok[] {
  if (p.samofakturacia && !cudziaMena && Array.isArray(p.items) && p.items.length) {
    const sadzby = sumySamofaktury(
      p.items.map((x: any) => prepocitajPolozku(x, Number(x.vat_rate) > 0)),
      Number(p.discount_total ?? 0),
    ).sadzby;
    if (sadzby.length > 1) {
      return sadzby.map((x) => ({ sadzba: x.sadzba, zaklad: x.zaklad, dan: x.dan }));
    }
  }
  /*
    Faktúra s položkami vo viacerých sadzbách (materiál 23 % + kniha 5 %):
    keď položky sedia so súčtami, rozpíše sa po nich. Zo súčtov by vyšla jedna
    „priemerná" sadzba (20,65 % → 19 alebo 23 %) a zlé riadky priznania aj KV.
  */
  if (!cudziaMena) {
    const vsetky = rozpisPrijatej(p).filter((x: any) => !x.pdp);
    /*
      „Nie je predmetom DPH“ (správne a registračné poplatky) do priznania ani
      KV nepatrí vôbec. Uložený rozpis (`vat_breakdown`) platí aj s jedným
      riadkom — zo súčtov by sa sadzba dopočítala pomerom (5,61 / 384,39 →
      „1,46 %“).
    */
    const rozpis = vsetky.filter((x: any) => ideDoPriznania({ rate: x.sadzba, vat_category: x.vat_category }));
    const zRozpisu = Array.isArray(p.vat_breakdown) && p.vat_breakdown.length > 0;
    if (rozpis.length > 1 || (rozpis.length && (zRozpisu || rozpis.length < vsetky.length))) {
      return rozpis.map((x: any) => ({ sadzba: Number(x.sadzba) || 0, zaklad: x.zaklad, dan: x.dph }));
    }
    if (vsetky.length && !rozpis.length) return [];
  }
  return [riadokZoSum(zaklad, dan, den)];
}

/** Výsledok prepočtu dokladu pre výkaz: doplnený kurz, alebo `null` = bez kurzu (s dôvodom). */
type KurzyPreVykaz = Map<string, { mena: string; kurz: KurzVykazu | null; dovod: DovodBezKurzu }>;

/** Pamäť kurzov `mena|deň` → kurz, alebo dôvod, prečo nie je (zdieľaná medzi volaniami). */
export type PamatKurzov = Map<string, { kurz: OficialnyKurz; dovod: DovodBezKurzu }>;

const pridajDni = (den: string, n: number) => {
  const d = new Date(`${den}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Dnešný deň v Bratislave (`RRRR-MM-DD`). */
const dnesBa = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Bratislava" });

/** Zlúči intervaly [od, do] (dni RRRR-MM-DD), ktoré sa prekrývajú alebo dotýkajú. */
function zlucIntervaly(xs: [string, string][]): [string, string][] {
  const zor = [...xs].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const out: [string, string][] = [];
  for (const [od, po] of zor) {
    const posl = out[out.length - 1];
    if (posl && od <= pridajDni(posl[1], 1)) {
      if (po > posl[1]) posl[1] = po;
    } else out.push([od, po]);
  }
  return out;
}

/** Meny referenčných kurzov ECB (bez RUB — pozastavený od 2022, HRK a BGN zanikli). */
const MENY_ECB = new Set([
  "USD", "JPY", "CZK", "DKK", "HUF", "PLN", "RON", "SEK", "GBP", "CHF", "ISK", "NOK", "TRY", "AUD", "BRL",
  "CAD", "CNY", "HKD", "IDR", "ILS", "INR", "KRW", "MXN", "MYR", "NZD", "PHP", "SGD", "THB", "ZAR",
]);
/** Meny denného kurzového lístka ČNB. */
const MENY_CNB = new Set([
  "AUD", "BRL", "CAD", "CHF", "CNY", "DKK", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS", "INR", "ISK", "JPY",
  "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "XDR", "ZAR",
]);

/**
 * Kurzy len z uložených tabuliek — výkaz nič nesťahuje a nečaká (nginx preruší
 * volanie po 30 s), pravidlá ako `kurzPreDoklad`:
 *  - SK: `exchange_rates` (ECB) k dňu pred dodaním, CZ: `kurzy_cnb` k dňu plnenia,
 *  - DE: BMF za mesiac dodania (`kurzy_bmf`), inak predbežne ECB z dňa dodania.
 * Na menu sa číta len okolie potrebných dní (± 7 dní, zlúčené, po stránkach).
 * Chýbajúci kurz meny, ktorú banka vydáva, sa stiahne na pozadí (najstarší
 * chýbajúci deň za menu a rok) — výkaz otvorený o chvíľu ho už má. Mena mimo
 * zoznamu bez čerstvého kurzu (AZN, RUB) = banka ju nevydáva.
 */
async function kurzyZPamate(
  krajina: KrajinaKurzu,
  nastavenieDe: NastavenieKurzuDe | null,
  poziadavky: { mena: string; den: string }[],
  pamat: PamatKurzov,
  chyby: Set<string>,
): Promise<void> {
  const chybaju = [...new Map(poziadavky.map((x) => [`${x.mena}|${x.den}`, x])).values()].filter(
    (x) => !pamat.has(`${x.mena}|${x.den}`),
  );
  if (!chybaju.length) return;
  // Testy nesmú siahať na ostrú pamäť kurzov (vitest načíta `.env` s ostrými kľúčmi).
  if (process.env.VITEST) {
    for (const x of chybaju) pamat.set(`${x.mena}|${x.den}`, { kurz: null, dovod: "nestiahnuty" });
    return;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { denKurzu, mesiacBmf } = await import("./kurzy");
  const db = supabaseAdmin as any;
  const dnes = dnesBa();
  const nastav = (x: { mena: string; den: string }, kurz: OficialnyKurz, dovod: DovodBezKurzu) => {
    if (dovod === "chyba") chyby.add(`${x.mena}|${x.den}`);
    else pamat.set(`${x.mena}|${x.den}`, { kurz, dovod });
  };
  /** Na stiahnutie na pozadí: `mena|rok` → najstarší chýbajúci deň. */
  const stiahnut = new Map<string, string>();
  const naStiahnutie = (mena: string, den: string) => {
    const k = `${mena}|${den.slice(0, 4)}`;
    const d = stiahnut.get(k);
    if (!d || den < d) stiahnut.set(k, den);
  };

  // DE + BMF: mesačný kurz z pamäte; čo v nej nie je, ide predbežne na ECB z dňa dodania.
  let ecbPoziadavky = chybaju;
  if (nastavenieDe === "bmf") {
    ecbPoziadavky = [];
    const mesiace = [...new Set(chybaju.map((x) => mesiacBmf(x.den)))];
    const meny = [...new Set(chybaju.map((x) => x.mena))];
    let bmf: any[] = [];
    let chyba = false;
    try {
      bmf = await vsetkyRiadky((od, po) =>
        db.from("kurzy_bmf").select("mesiac, mena, kurz").in("mena", meny).in("mesiac", mesiace).order("mesiac").order("mena").range(od, po),
      );
    } catch (e) {
      chyba = true;
      console.warn("[dph-vykazy] kurzy BMF:", String((e as Error)?.message ?? e));
    }
    for (const x of chybaju) {
      const mesiac = mesiacBmf(x.den);
      const k = bmf.find((r) => r.mena === x.mena && String(r.mesiac).slice(0, 10) === mesiac);
      if (k && Number(k.kurz) > 0) nastav(x, { kurz: Number(k.kurz), den: mesiac, zdroj: "bmf" }, null);
      else if (chyba) nastav(x, null, "chyba");
      else {
        // Uzavretý mesiac bez kurzu BMF — BMF sa stiahne na pozadí, dovtedy predbežne ECB.
        if (mesiac < mesiacBmf(dnes)) naStiahnutie(x.mena, x.den);
        ecbPoziadavky.push(x);
      }
    }
  }

  const tab = krajina === "CZ" ? "kurzy_cnb" : "exchange_rates";
  const vydava = krajina === "CZ" ? MENY_CNB : MENY_ECB;
  // DE: ECB z dňa dodania; SK: deň pred dodaním; CZ: deň plnenia.
  const hranicaPre = (den: string) => (nastavenieDe ? den : denKurzu(den, krajina));
  const zdrojKurzu: ZdrojKurzu =
    krajina === "CZ" ? "cnb" : nastavenieDe === "bmf" ? "ecb_predbezne" : nastavenieDe ? "ecb_tageskurs" : "ecb";
  const podlaMeny = new Map<string, { mena: string; den: string }[]>();
  for (const x of ecbPoziadavky) podlaMeny.set(x.mena, [...(podlaMeny.get(x.mena) ?? []), x]);
  await Promise.all(
    [...podlaMeny.entries()].map(async ([mena, xs]) => {
      const intervaly = zlucIntervaly(xs.map((x) => [pridajDni(hranicaPre(x.den), -7), pridajDni(hranicaPre(x.den), 7)]));
      const riadky: { den: string; kurz: number }[] = [];
      let najnovsi: string | null = null;
      try {
        for (const [od, po] of intervaly) {
          const r = await vsetkyRiadky((a, b) =>
            db.from(tab).select("den, kurz").eq("mena", mena).gte("den", od).lte("den", po).order("den").range(a, b),
          );
          riadky.push(...r.map((x: any) => ({ den: String(x.den).slice(0, 10), kurz: Number(x.kurz) })));
        }
        if (!vydava.has(mena)) {
          // Mena mimo zoznamu: platí, len kým banka kurz vydávala (posledný uložený deň).
          const { data, error } = await db.from(tab).select("den").eq("mena", mena).order("den", { ascending: false }).limit(1);
          if (error) throw new Error(error.message);
          najnovsi = data?.[0]?.den ? String(data[0].den).slice(0, 10) : null;
        }
      } catch (e) {
        console.warn("[dph-vykazy] kurzy z pamäte:", String((e as Error)?.message ?? e));
        for (const x of xs) nastav(x, null, "chyba");
        return;
      }
      for (const x of xs) {
        const hranica = hranicaPre(x.den);
        const k = kurzZRiadkov(riadky, hranica, dnes);
        if ("kurz" in k) {
          nastav(x, { kurz: k.kurz, den: k.den, zdroj: zdrojKurzu }, null);
          continue;
        }
        if (!vydava.has(mena) && (!najnovsi || najnovsi < pridajDni(hranica, -30))) {
          nastav(x, null, "nevydava");
          continue;
        }
        nastav(x, null, k.dovod);
        if (k.dovod === "nestiahnuty") naStiahnutie(mena, x.den);
      }
    }),
  );
  if (stiahnut.size) {
    void import("./kurzy.server")
      .then(async ({ kurzPreDoklad }) => {
        for (const [k, den] of stiahnut) {
          await kurzPreDoklad(k.split("|")[0]!, den, krajina, nastavenieDe).catch(() => null);
        }
      })
      .catch((e) => console.warn("[dph-vykazy] sťahovanie kurzov:", String((e as Error)?.message ?? e)));
  }
}

/**
 * Nájde doklady obdobia v cudzej mene bez použiteľného prepočtu a určí im
 * kurz. Riadky z databázy sa nemenia — kurz je v mape (kľúč `tabuľka:id`),
 * doklad bez kurzu tam má `kurz: null` a dôvod.
 *
 * Len doklady, ktoré do obdobia môžu patriť: niektorý ich dátum (dodanie,
 * vystavenie, prijatie, DPH, úhrada) je v období, alebo pri prijatej v ňom
 * padne 101. deň po splatnosti (§ 53b). Daňové doklady k prijatej platbe
 * (zálohy) aj zo starších období, keď ich odpočítava faktúra z obdobia.
 */
async function kurzyPreVykaz(
  krajina: KrajinaKurzu,
  nastavenieDe: NastavenieKurzuDe | null,
  okno: { od: string; doDna: string },
  faktury: any[],
  prijate: any[],
  bloky: any[],
  odpoctyFaktury: Map<string, string[]>,
  podvrhnuty?: (mena: string, den: string) => Promise<OficialnyKurz>,
  pamat: PamatKurzov = new Map(),
): Promise<KurzyPreVykaz> {
  const vysledok: KurzyPreVykaz = new Map();
  const mena = (r: any) => String(r?.currency ?? "").trim().toUpperCase();
  const vObdobi = (x: unknown) => {
    const d = String(x ?? "").slice(0, 10);
    return d >= okno.od && d <= okno.doDna;
  };
  const vOkne = (r: any, prijata: boolean) => {
    if (
      [r.delivery_date, r.issue_date, r.received_date, r.datum_dph, r.payment_date, r.paid_at].some(vObdobi)
    )
      return true;
    const spl = String(r.povodna_splatnost || r.due_date || "").slice(0, 10);
    return prijata && /^\d{4}-\d{2}-\d{2}$/.test(spl) && vObdobi(pridajDni(spl, 101));
  };
  /*
    Zálohy (zálohové faktúry), ktoré odpočítava faktúra z obdobia — ich daňový
    doklad k platbe býva zo staršieho obdobia a jeho kurz treba pre odpočet.
  */
  const odpocitavane = new Set<string>();
  for (const f of faktury)
    if (vOkne(f, false)) for (const z of odpoctyFaktury.get(f.id) ?? []) odpocitavane.add(z);
  const treba: { kluc: string; r: any; den: string | null; zaloha?: boolean }[] = [];
  for (const f of faktury) {
    if (!jeCudziaMena(f.currency, krajina)) continue;
    const odpocitavanaZaloha = f.type === "advance_payment" && odpocitavane.has(f.advance_invoice_id);
    if (!vOkne(f, false) && !odpocitavanaZaloha) continue;
    // Kurz z prenosu (Doklado, SuperFaktúra) bez prepočtu sa overí; faktúra z Faktera má kurz aj sumy.
    const bezPrepoctu = f.subtotal_eur == null && f.vat_total_eur == null;
    if (ulozenyKurzMozny(f.exchange_rate) && !(f.import_source && bezPrepoctu)) continue;
    treba.push({ kluc: `invoices:${f.id}`, r: f, den: denKurzuDokladu(f), zaloha: odpocitavanaZaloha });
  }
  for (const p of prijate) {
    if (!jeCudziaMena(p.currency, krajina) || !vOkne(p, true)) continue;
    if (p.vat_amount_eur != null || p.amount_without_vat_eur != null) continue;
    treba.push({ kluc: `purchase_invoices:${p.id}`, r: p, den: denKurzuDokladu(p) });
  }
  for (const d of bloky) {
    if (!jeCudziaMena(d.currency, krajina) || !vObdobi(d.issue_date)) continue;
    if (ulozenyKurzMozny(d.exchange_rate) && d.exchange_rate_source) continue;
    treba.push({ kluc: `expense_documents:${d.id}`, r: d, den: denKurzuDokladu({ issue_date: d.issue_date }) });
  }
  if (!treba.length) return vysledok;

  const poziadavky = treba.filter((t) => t.den).map((t) => ({ mena: mena(t.r), den: t.den! }));
  // Chyba načítania sa do zdieľanej pamäte neukladá — ďalšie volanie to skúsi znova.
  const chyby = new Set<string>();
  if (podvrhnuty) {
    for (const x of poziadavky) {
      const k = `${x.mena}|${x.den}`;
      if (pamat.has(k) || chyby.has(k)) continue;
      try {
        const kurz = await podvrhnuty(x.mena, x.den);
        pamat.set(k, { kurz, dovod: kurz ? null : "nestiahnuty" });
      } catch {
        chyby.add(k);
      }
    }
  } else await kurzyZPamate(krajina, nastavenieDe, poziadavky, pamat, chyby);

  for (const { kluc, r, den, zaloha } of treba) {
    const m = mena(r);
    const z = den
      ? chyby.has(`${m}|${den}`)
        ? { kurz: null, dovod: "chyba" as const }
        : pamat.get(`${m}|${den}`)
      : null;
    let k = z?.kurz ? vyberKurzVykazu(r.exchange_rate, z.kurz, krajina) : null;
    /*
      Záloha odpočítaná faktúrou obdobia bez oficiálneho kurzu (nie pri chybe
      načítania): ostáva jej kurz, ak ho počítalo Faktero (vyplnený zdroj kurzu).
    */
    if (!k && zaloha && z?.dovod !== "chyba" && r.exchange_rate_source && ulozenyKurzDoveryhodny(r, krajina)) {
      const u = Number(r.exchange_rate);
      k = { kurz: u, zaJednu: domacejZaJednotku(u, krajina === "CZ" ? "CZ" : "SK"), den: null, zdroj: null, povod: "ulozeny" };
    }
    vysledok.set(kluc, { mena: m, kurz: k, dovod: k ? null : (z?.dovod ?? null) });
  }
  return vysledok;
}

/** Vystavená faktúra s kurzom, ktorý platí pre výkaz (riadok z DB sa nemení). */
function sKurzomVykazu<T extends { id?: unknown; exchange_rate?: unknown }>(kurzy: KurzyPreVykaz, tab: string, r: T): T {
  const z = kurzy.get(`${tab}:${r.id}`);
  return z ? { ...r, exchange_rate: z.kurz ? z.kurz.kurz : null } : r;
}

/** Prijatá faktúra s prepočtom do domácej meny pre výkaz (kópia, riadok z DB sa nemení). */
function prijataSPrepoctom(kurzy: KurzyPreVykaz, p: any): any {
  const z = kurzy.get(`purchase_invoices:${p.id}`);
  if (!z?.kurz) return p;
  return {
    ...p,
    amount_without_vat_eur: doDomacej(p.amount_without_vat, z.kurz.zaJednu),
    vat_amount_eur: doDomacej(p.vat_amount, z.kurz.zaJednu),
  };
}

/** Výtka k dokladu, ktorému výkaz kurz doplnil (alebo ho nenašiel). */
function vytkaKurzu(
  kurzy: KurzyPreVykaz,
  kluc: string,
  krajina: KrajinaKurzu,
  bmf = false,
): { bezKurzu: boolean; text: string } | null {
  const z = kurzy.get(kluc);
  if (!z) return null;
  if (!z.kurz) return { bezKurzu: true, text: textBezKurzu(z.mena, krajina, z.dovod, bmf) };
  return { bezKurzu: false, text: textDoplnenehoKurzu(z.mena, z.kurz, krajina) };
}
