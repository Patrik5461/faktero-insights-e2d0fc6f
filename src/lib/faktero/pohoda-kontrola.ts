import { vyzeraAkoPredmetMailu } from "./predmet-mailu";
/*
  Kontrola dokladu pred odovzdaním do Pohody.

  Audit 22. 10. 2026 našiel doklady, ktoré Pohoda prijala, ale zaúčtovala
  zle: prenesenie daňovej povinnosti bez IČ DPH odberateľa (KV A.2 sa nedá
  vyplniť), prijaté prenesenie bez členenia pre samozdanenie, DPH rovnú
  základu, zaúčtované doklady bez predkontácie, hotovostné bločky bez
  pokladne. Automatický konektor a mesačný balík z cronu taký doklad
  vynechajú a povedia prečo („číslo — dôvod“). Ručný export (Patrik 13. 11.
  2026: „môže upozorniť, ale má dovoliť exportovať aj napriek významným
  chybám“) ich ukáže ako „Závažné“ a po potvrdení doklad pustí — okrem
  prekážok stavu (`prekazkaStavuDokladu`: faktúra cudzej firmy, duplicita).

  Čisté funkcie bez prístupu k databáze — volá ich generátor XML
  (`export.server.ts`) aj prehľad pred odovzdaním.
*/

import { jeZnamaSadzba, krajinaDane } from "./vat-rates";
import { hornaHranicaOdchylky } from "./dph-pravidlo";
import { KRAJINY_EU } from "./vies";
import { kodPokladneDokladu, menaPokladneDokladu } from "./pokladne";
import { kvPrijatehoDokladu, kvSekcia } from "./kv-urcenie";
import { pismenoPreneseniaKv } from "./ciselnik-obrazok";
import { skratkaPredkontacie, type MapaPredkontaciiPohody } from "./pohoda-predkontacia";
import { DOVOD_CUDZIA } from "./cudzia-faktura";
import { DOVOD_ROZPIS_NA_KONTROLE, jeRozpisNaKontrole } from "./rozpis-na-kontrole";
import { nacitajRozuctovanie, rozpisBlocku } from "./rozuctovanie";
import { chybaUlozenehoRozuctovaniaVystavenej, platneRozuctovanieVystavenej } from "./rozuctovanie-vystavenej";
import { ucinneClenenie as clenenieZauctovania } from "./clenenie-zauctovania";
import { domacaMena } from "./kurzy";
import { isAccountingDocument } from "./uctovny-doklad";
import { TYP_POHODY_PRIJATY_DANOVY } from "./prijaty-danovy-doklad";
import { chybaClenenieMimoTuzemska, clenenieMimoTuzemska } from "./clenenie-vystavenej";
import {
  DOVOD_NEPLATITEL_PRIJATY,
  DOVOD_NEPLATITEL_VYSTAVENA,
  jeNeplatitel,
  jeNezahrnovat,
  prekazkaClenenia,
} from "./uctovanie-agenda";
import { denPlatitelstva } from "./dph-rezim";

/**
 * Členenie DPH vydanej faktúry v tuzemskom prenesení (§ 69 ods. 12), keď
 * firma vlastné nenastavila. Kód zo základných členení SK Pohody
 * (`ZAKLADNE_CLENENIA_DPH` v `predkontacie.ts`); Stormware ho opisuje ako
 * členenie typu „pdp“, ktoré nuluje daň a doplní text o prenesení.
 * Česká Pohoda má pre § 92a tú istú skratku: „UDpdp“ (ř. 25, KH A.1) —
 * Portál POHODA, https://portal.pohoda.cz/dane-ucetnictvi-mzdy/dph/samovymereni-dph-v-programu-pohoda
 * (overené 31. 10. 2026; predtým sa českej firme bez nastavenia doklad zastavil).
 */
export const PREDVOLENE_CLENENIE_PDP_VYDANE = "UDpdp";
/**
 * Česká Pohoda, prijaté plnenie v režime § 92a: „DDpdp“ (povinnosť priznať
 * daň, ř. 10/11, KH B.1); odpočet si Pohoda dopočíta (PDpdp). Slovenská
 * firma predvolené nemá — kód samozdanenia SK Pohody sa verejne overiť nedal.
 */
export const PREDVOLENE_CLENENIE_PDP_PRIJATE_CZ = "DDpdp";

/** Členenie prijatého dokladu v prenesení: nastavenie firmy, CZ inak DDpdp. */
export function clenenieprijatejPdp(nastavenia: Riadok | null | undefined, cz: boolean): string {
  return kod(nastavenia?.clenenieDphPdpPrijata) || (cz ? PREDVOLENE_CLENENIE_PDP_PRIJATE_CZ : "");
}
/** Kontrolný výkaz DPH — vydané faktúry v prenesení (§ 69 ods. 12 písm. f) až j)). */
export const KV_PDP_VYDANE = "A2";
/** Kontrolný výkaz DPH — prijaté plnenie, pri ktorom daň platí odberateľ (§ 69 ods. 12). */
export const KV_PDP_PRIJATE = "B1";

type Riadok = Record<string, any>;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Tuzemské prenesenie daňovej povinnosti na celej faktúre. `reverse_charge`
 * nesie aj dodanie do EÚ a vývoz — tie majú vlastný typ a do A.2 nepatria.
 * Staršie faktúry typ nemajú; tuzemské sú, keď je odberateľ z krajiny firmy.
 */
export function jeTuzemskePdp(inv: Riadok | null | undefined, company?: Riadok | null): boolean {
  if (!inv?.reverse_charge) return false;
  const typ = String(inv.reverse_charge_type ?? "").trim();
  if (typ === "domestic_69") return true;
  if (typ) return false;
  const krajina = String(inv.customer_country ?? "")
    .trim()
    .toUpperCase();
  return !krajina || krajina === krajinaDane(company?.country);
}

/** Položky v prenesení na inak bežnej faktúre (zmiešaná faktúra). */
export function maPdpPolozky(
  inv: Riadok | null | undefined,
  items: Riadok[] | null | undefined,
): boolean {
  return !inv?.reverse_charge && (items ?? []).some((it) => Boolean(it?.prenesenie));
}

/** Tolerancia na zaokrúhlenie DPH po položkách. */
export function toleranciaDph(zaklad: number, poloziek = 1): number {
  return Math.max(0.05, 0.01 * poloziek, 0.002 * Math.abs(zaklad));
}

/** Sedí daň so základom pri sadzbe? */
export function dphSedi(zaklad: number, dph: number, sadzba: number, poloziek = 1): boolean {
  return Math.abs(r2(dph) - r2((zaklad * sadzba) / 100)) <= toleranciaDph(zaklad, poloziek);
}

/**
 * Ručne potvrdená DPH (Patrik 8. 12.: GoDaddy 21,99 + DPH 5,10 podľa dokladu,
 * výpočet 5,06) — riadok smie byť od základ × sadzba ďalej ako zaokrúhlenie,
 * najviac o `hornaHranicaOdchylky`. Do Pohody ide daň tak, ako je na doklade.
 */
export function dphVHraniciRucnej(zaklad: number, dph: number, sadzba: number): boolean {
  const vypocet = r2((zaklad * sadzba) / 100);
  return Math.abs(r2(dph) - vypocet) <= hornaHranicaOdchylky(vypocet) + 1e-9;
}

const kod = (v: unknown) => String(v ?? "").trim();
const jePdpKod = (v: unknown) => /pdp/i.test(kod(v));

/*
  Dĺžky polí podľa schém Stormware (type.xsd, invoice.xsd version_2). Export
  dlhšiu hodnotu skráti — pri čísle dokladu či IČ DPH by to bola tichá chyba
  (iné číslo v Pohode, nesprávne IČ DPH v kontrolnom výkaze), preto sa taký
  doklad radšej zastaví.
*/
export const DLZKY_POHODY = {
  /** `numberRequested` (string32NotEmpty), `originalDocument` (documentNumberType). */
  cislo: 32,
  ico: 15,
  dic: 18,
  icDph: 18,
} as const;

const dlzka = (v: unknown) => kod(v).length;

/** Spoločné pravidlá partnera: dĺžky IČO, DIČ a IČ DPH. */
function prekazkaPartnera(
  cislo: string,
  kto: string,
  ico: unknown,
  dic: unknown,
  icDph: unknown,
): string | null {
  if (dlzka(ico) > DLZKY_POHODY.ico)
    return `${cislo} — IČO ${kto} „${kod(ico)}“ je dlhšie ako ${DLZKY_POHODY.ico} znakov — Pohoda ho neprijme, opravte ho`;
  if (dlzka(dic) > DLZKY_POHODY.dic)
    return `${cislo} — DIČ ${kto} „${kod(dic)}“ je dlhšie ako ${DLZKY_POHODY.dic} znakov — opravte ho`;
  if (dlzka(icDph) > DLZKY_POHODY.icDph)
    return `${cislo} — IČ DPH ${kto} „${kod(icDph)}“ je dlhšie ako ${DLZKY_POHODY.icDph} znakov — opravte ho`;
  if (kod(icDph) && !/^[A-Z]{2}[0-9A-Z+*.]{1,16}$/i.test(kod(icDph).replace(/\s/g, "")))
    return `${cislo} — IČ DPH ${kto} „${kod(icDph)}“ nemá tvar IČ DPH (kód štátu a číslo) — kontrolný výkaz ho neprijme`;
  return null;
}

/**
 * Polia, ktoré by Pohoda (alebo kontrolný výkaz z nej) odmietla: číslo
 * dokladu, dátum, mena, dĺžky a tvar údajov partnera.
 */
export function prekazkaPoliVydanej(invoice: Riadok, company: Riadok): string | null {
  const cisloRaw = kod(invoice?.invoice_number);
  const cislo = cisloRaw || "?";
  if (!cisloRaw) return `? — faktúra bez čísla — Pohoda doklad bez čísla nezaloží`;
  if (cisloRaw.length > DLZKY_POHODY.cislo)
    return `${cislo} — číslo dokladu má ${cisloRaw.length} znakov, Pohoda prijme najviac ${DLZKY_POHODY.cislo} — skráťte formát číselného radu`;
  if (kod(invoice?.issue_date) && !/^\d{4}-\d{2}-\d{2}/.test(kod(invoice?.issue_date)))
    return `${cislo} — dátum vystavenia „${kod(invoice?.issue_date)}“ nie je platný dátum — Pohoda by doklad zaradila k dnešnému dňu`;
  const mena = kod(invoice?.currency);
  if (mena && !/^[A-Z]{3}$/.test(mena.toUpperCase()))
    return `${cislo} — mena „${mena}“ nie je kód ISO (EUR, CZK…) — Pohoda ju nepozná`;
  const p = prekazkaPartnera(
    cislo,
    "odberateľa",
    invoice?.customer_ico,
    invoice?.customer_dic,
    invoice?.customer_ic_dph,
  );
  if (p) return p;
  // KV A.2 (ručne zvolené) chce IČ DPH odberateľa — prenesenie overuje prekazkaVydanej.
  if (
    krajinaDane(company?.country) !== "CZ" &&
    kvSekcia(invoice?.kv_clenenie) === KV_PDP_VYDANE &&
    !kod(invoice?.customer_ic_dph)
  )
    return `${cislo} — členenie KV A.2 bez IČ DPH odberateľa — doplňte IČ DPH alebo zmeňte členenie`;
  return null;
}

/**
 * To isté pre prijatú faktúru (číslo dodávateľa, dátum, IČO/DIČ/IČ DPH
 * dodávateľa). Chýbajúce číslo či IČ DPH pri KV hlási `varovanieKvPrijatej`.
 */
export function prekazkaPoliPrijateho(d: Riadok): string | null {
  /*
    Bloček nie: číslo bločku je identifikátor eKasa (dlhší ako 32 znakov
    a do Pohody ide skrátený len na dohľadanie) a do KV ide sumárne (B.3).
  */
  if (!d?._typPohody) return null;
  const cisloRaw = kod(d?._povodneCislo || d?.document_number);
  const cislo = cisloRaw || "?";
  if (cisloRaw.length > DLZKY_POHODY.cislo)
    return `${cislo} — číslo faktúry dodávateľa má ${cisloRaw.length} znakov, Pohoda prijme najviac ${DLZKY_POHODY.cislo} — opravte ho`;
  if (kod(d?.issue_date) && !/^\d{4}-\d{2}-\d{2}/.test(kod(d?.issue_date)))
    return `${cislo} — dátum dokladu „${kod(d?.issue_date)}“ nie je platný dátum — Pohoda by ho zaradila k dnešnému dňu`;
  return prekazkaPartnera(
    cislo,
    "dodávateľa",
    d?.supplier_ico,
    d?.supplier_dic,
    d?.supplier_ic_dph,
  );
}

/**
 * Prijatá faktúra v kontrolnom výkaze (B.1, B.2, C.2) bez čísla faktúry alebo
 * IČ DPH dodávateľa. Pohoda ju prijme, ale kontrolný výkaz z nej finančná
 * správa vráti — preto upozornenie (doklad sa nezastaví: AI pri čítaní
 * IČ DPH občas nenájde a účtovníčka ho doplní v Pohode).
 */
export function varovanieKvPrijatej(d: Riadok, company?: Riadok | null): string | null {
  const blocek = !d?._typPohody;
  const cisloRaw = kod(d?._povodneCislo || d?.document_number);
  const cislo = cisloRaw || "?";
  if (blocek || !company || krajinaDane(company?.country) === "CZ") return null;
  const rozpis: { dph?: number; pdp?: boolean }[] = Array.isArray(d?.vat_breakdown)
    ? d.vat_breakdown
    : rozpisBlocku(d);
  const dobropis = d?._typPohody === "receivedCreditNotice";
  const kv = kvPrijatehoDokladu({
    kvDokladu: d?.kv_clenenie,
    blocek: false,
    dobropis,
    pdp: Boolean(d?._pdp),
    rezim: d?._rezim ?? null,
    maDph: rozpis.some((r) => Math.abs(Number(r?.dph ?? 0)) > 0.005) || Boolean(d?._pdp),
    odpocet: d?.odpocet,
    clenenieDph: d?.pohoda_clenenie_dph,
    // Nadobudnutie patrí do KV B.1 (pohoda-kv.ts).
    nadobudnutieDoB1: true,
  });
  /*
    Samozdanenie (prenesenie, služba zo zahraničia, tovar z EÚ) — faktúra ide
    do Pohody s KV „KN“ a do B.1 ju dávajú interné doklady Priznanie a
    Odpočet DPH (`samozdanenie-pohoda.ts`) s číslom faktúry dodávateľa a jeho
    IČ DPH. Dodávateľ mimo EÚ IČ DPH nemá — B.1 ho vtedy neuvádza.
  */
  const samozdanenie =
    kv === "B1" && (d?._typPohody === "receivedInvoice" || d?._typPohody === "receivedCreditNotice");
  const co = samozdanenie
    ? "samozdanenie v kontrolnom výkaze (B1 cez interné doklady Priznanie a Odpočet DPH)"
    : `prijatá faktúra v kontrolnom výkaze (${kv})`;
  if (/^(B1|B2|C2)$/.test(kv)) {
    if (!cisloRaw) return `${cislo} — ${co} bez čísla faktúry dodávateľa — doplňte ho`;
    const krajinaDodavatela = kod(d?.supplier_country).toUpperCase();
    const mimoEu =
      samozdanenie && /^[A-Z]{2}$/.test(krajinaDodavatela) && !(KRAJINY_EU as readonly string[]).includes(krajinaDodavatela);
    if (!kod(d?.supplier_ic_dph) && !mimoEu)
      return samozdanenie
        ? `${cislo} — ${co} bez IČ DPH dodávateľa — doplňte ho`
        : `${cislo} — ${co} bez IČ DPH dodávateľa — doplňte ho, alebo ak dodávateľ nie je platiteľ, faktúra nemá mať DPH`;
  }
  return null;
}

/**
 * Dôvod, prečo vydaná faktúra do Pohody nesmie ísť — alebo `null`.
 * `nastavenia` sú tie isté ako pre `polozkyFaktur` (predvolené kódy firmy).
 */
export function prekazkaVydanej(
  invoice: Riadok,
  items: Riadok[],
  company: Riadok,
  nastavenia?: Riadok | null,
): string | null {
  const cislo = invoice?.invoice_number ?? "?";
  const cz = krajinaDane(company?.country) === "CZ";
  const typ = String(invoice?.type ?? "regular");
  const zalohova = typ === "proforma";
  // Zálohová faktúra sa neúčtuje — rozúčtovanie, členenia ani predkontácia sa nekontrolujú.
  const uctovny = isAccountingDocument(typ);
  const tuzemskePdp = jeTuzemskePdp(invoice, company);
  const pdpPolozky = maPdpPolozky(invoice, items);

  {
    const dovod = prekazkaPoliVydanej(invoice, company);
    if (dovod) return dovod;
  }

  /*
    Daňový doklad k prijatej platbe bez predkontácie (vlastnej ani
    z Predkontácie → daňový doklad k platbe) by išiel do Pohody s „Neviem“ —
    zastaví sa (predtým len upozornenie).
  */
  {
    const dovod = varovanieDokladuKPlatbe(invoice, nastavenia);
    if (dovod) return dovod;
  }

  // Prenesenie: odberateľ musí mať IČ DPH (SK KV A.2, CZ KH A.1 chce DIČ).
  if ((tuzemskePdp || pdpPolozky) && !zalohova) {
    const icDph = kod(invoice?.customer_ic_dph) || (cz ? kod(invoice?.customer_dic) : "");
    if (!icDph)
      return `${cislo} — prenesenie daňovej povinnosti bez IČ DPH odberateľa (kontrolný výkaz ${cz ? "A.1" : "A.2"} ho vyžaduje) — doplňte IČ DPH alebo prenesenie zrušte`;
  }

  // KV A.2 bez podkódu (A2SP, A2CN, A2MT, A2IO) — Pohoda všeobecné A2 nepozná.
  {
    const dovod = prekazkaKvPrenesenia(invoice, items, company);
    if (dovod) return dovod;
  }

  // Česká firma: predvolené členenie pre prenesenie nie je (UDpdp je slovenské).
  if (cz && !zalohova) {
    const bezClenenia =
      (tuzemskePdp &&
        !kod(invoice?.pohoda_clenenie_dph) &&
        !clenenieVydanejPdp(nastavenia, company)) ||
      (pdpPolozky &&
        !clenenieVydanejPdp(nastavenia, company) &&
        (items ?? []).some((it) => it?.prenesenie && !kod(it?.pohoda_clenenie_dph)));
    if (bezClenenia)
      return `${cislo} — prenesenie daňovej povinnosti (§ 92a) bez členenia DPH — nastavte členenie pre prenesenie v Účtovníctvo → Predkontácie (Vydaná faktúra — prenesenie daňovej povinnosti)`;
  }

  // Neplatiteľ daň nevyčísľuje — faktúra s DPH by v Pohode išla do priznania.
  if (jeNeplatitel(company, denPlatitelstva(invoice ?? {})) && Math.abs(Number(invoice?.vat_total ?? 0)) > 0.005)
    return `${cislo} — ${DOVOD_NEPLATITEL_VYSTAVENA}`;

  // OSS, dodanie do EÚ a vývoz s tuzemským členením DPH alebo KV (nálezy K1, V2).
  {
    const dovod = chybaClenenieMimoTuzemska(invoice, company?.country);
    if (dovod) return `${cislo} — ${dovod}`;
  }

  // Členenie, ktoré má firma v Pohode vypnuté — Pohoda by ho zmenila na UD (15. 11. 2026).
  if (!zalohova) {
    const dovod = prekazkaVypnutehoClenenia(invoice, items, company, nastavenia);
    if (dovod) return dovod;
  }

  /*
    Rozúčtovanie, ktoré po úprave faktúry nesedí so sumami položiek — bez
    zastavenia by do Pohody potichu odišla faktúra bez neho (kódy hlavičky).
  */
  if (uctovny) {
    const dovod = chybaUlozenehoRozuctovaniaVystavenej(invoice, items);
    if (dovod)
      return `${cislo} — rozúčtovanie nesedí s faktúrou (${dovod}) — upravte alebo zrušte rozúčtovanie v zaúčtovaní faktúry`;
  }

  // Členenie a KV musia patriť vydaným dokladom (PALIERA FA20260004 odišla s PD).
  if (uctovny) {
    const rozuctovanie = nacitajRozuctovanie(invoice?.rozuctovanie);
    const dovod = prekazkaClenenia(
      "vydane",
      [
        kod(invoice?.pohoda_clenenie_dph) || kod(nastavenia?.clenenieDph),
        ...(items ?? []).map((it) => it?.pohoda_clenenie_dph),
        ...rozuctovanie.map((r) => r.clenenie),
      ],
      [
        invoice?.kv_clenenie,
        ...(items ?? []).map((it) => it?.kv_clenenie),
        ...rozuctovanie.map((r) => r.kv),
      ],
    );
    if (dovod) return `${cislo} — ${dovod}`;
  }

  // DPH po sadzbách musí sedieť so základom (audit: DPH = základ).
  const poSadzbach = new Map<number, { zaklad: number; dph: number; n: number }>();
  for (const it of items ?? []) {
    if (it?.prenesenie || invoice?.reverse_charge) {
      if (Math.abs(Number(it?.vat_amount ?? 0)) > 0.005)
        return `${cislo} — položka v prenesení daňovej povinnosti má DPH — opravte faktúru`;
      continue;
    }
    const s = Number(it?.vat_rate ?? 0) || 0;
    const r = poSadzbach.get(s) ?? { zaklad: 0, dph: 0, n: 0 };
    r.zaklad += Number(it?.subtotal ?? 0);
    r.dph += Number(it?.vat_amount ?? 0);
    r.n += 1;
    poSadzbach.set(s, r);
  }
  for (const [s, r] of poSadzbach) {
    if (!dphSedi(r.zaklad, r.dph, s, r.n))
      return `${cislo} — DPH ${r2(r.dph).toFixed(2)} nesedí so základom ${r2(r.zaklad).toFixed(2)} pri sadzbe ${s} % — opravte faktúru`;
  }

  // Členenie pre prenesenie na faktúre s daňou — v Pohode by išla do A.2 bez dane.
  const maDph = Math.abs(Number(invoice?.vat_total ?? 0)) > 0.005;
  if (!invoice?.reverse_charge && maDph && !zalohova) {
    if (jePdpKod(invoice?.pohoda_clenenie_dph) || kvSekcia(invoice?.kv_clenenie) === KV_PDP_VYDANE)
      return `${cislo} — členenie pre prenesenie daňovej povinnosti (${kod(invoice?.pohoda_clenenie_dph) || kod(invoice?.kv_clenenie)}), ale faktúra má DPH — opravte zaúčtovanie`;
  }

  // Zaúčtovaná faktúra musí mať kódy (vlastné, predvolené alebo pri všetkých položkách).
  if (invoice?.zauctovane_at && uctovny) {
    // Rozúčtovaná faktúra nesie kódy v riadkoch rozúčtovania (tie nahrádzajú položky).
    const rozuctovanie = nacitajRozuctovanie(invoice?.rozuctovanie);
    const vsetkyPolozky = (pole: string) =>
      rozuctovanie.length
        ? rozuctovanie.every((r) =>
            kod(pole === "pohoda_predkontacia" ? r.predkontacia : r.clenenie),
          )
        : (items ?? []).length > 0 && (items ?? []).every((it) => kod(it?.[pole]));
    const predvolenaPk =
      typ === "proforma"
        ? nastavenia?.predkontaciaZaloha
        : typ === "credit_note"
          ? nastavenia?.predkontaciaDobropis
          : nastavenia?.predkontacia;
    const pk =
      kod(invoice?.pohoda_predkontacia) ||
      kod(predvolenaPk) ||
      (vsetkyPolozky("pohoda_predkontacia") ? "x" : "");
    if (!pk) return `${cislo} — zaúčtovaná bez predkontácie — doplňte ju v zaúčtovaní faktúry`;
    if (!zalohova) {
      const cl =
        kod(invoice?.pohoda_clenenie_dph) ||
        (tuzemskePdp ? clenenieVydanejPdp(nastavenia, company) : kod(nastavenia?.clenenieDph)) ||
        (vsetkyPolozky("pohoda_clenenie_dph") ? "x" : "");
      if (!cl) return `${cislo} — zaúčtovaná bez členenia DPH — doplňte ho v zaúčtovaní faktúry`;
    }
  }
  return null;
}

/**
 * Členenie pre tuzemské prenesenie na vydanej faktúre: nastavenie firmy,
 * inak predvolené SK. Česká firma predvolené nedostane — vráti sa „“.
 */
export function clenenieVydanejPdp(nastavenia?: Riadok | null, company?: Riadok | null): string {
  const vlastne = kod(nastavenia?.clenenieDphPdp);
  if (vlastne) return vlastne;
  void company;
  return PREDVOLENE_CLENENIE_PDP_VYDANE;
}

/*
  Členenie DPH vydanej faktúry tak, ako ho dostane Pohoda — jediné miesto pre
  generátor XML (`polozkyFaktur`) aj kontrolu pred exportom (vypnuté členenia).
*/

/**
 * Číselník členení pre `clenenieMimoTuzemska` doplnený o kódy, ktoré má firma
 * v Pohode vypnuté (`vypnuteClenenia`) — presný kód režimu sa potom nenahradí
 * systémovým potichu, ale ostane a kontrola ho nahlási.
 */
function ciselnikSVypnutymi(nastavenia?: Riadok | null): Riadok[] | undefined {
  const vypnute = (nastavenia?.vypnuteClenenia ?? []) as string[];
  const ciselnik = (nastavenia?.cleneniaDph ?? undefined) as Riadok[] | undefined;
  if (!vypnute.length) return ciselnik;
  return [
    ...(ciselnik ?? []),
    ...vypnute.map((k) => ({ druh: "clenenie_dph", kod: k, popis: null, agenda: null, aktivne: false })),
  ];
}

/** Členenie DPH hlavičky vydanej faktúry v Pohode; „“ = bez členenia (zálohová faktúra). */
export function clenenieHlavickyVydanej(
  invoice: Riadok,
  company: Riadok,
  nastavenia?: Riadok | null,
): string {
  if (String(invoice?.type ?? "regular") === "proforma") return "";
  const tuzemskePdp = jeTuzemskePdp(invoice, company);
  /*
    OSS, dodanie do EÚ, trojstranný obchod a vývoz bez vlastného členenia
    dostanú kód svojho režimu (UN, UDdodEU, UDdod3, UNodpS…) — nie
    predvolené tuzemské (K1: OSS s UD a KV D.2) ani prenesenie (V2: UDpdp).
  */
  const mimo = tuzemskePdp
    ? undefined
    : clenenieMimoTuzemska(
        {
          reverseCharge: invoice?.reverse_charge,
          reverseChargeType: invoice?.reverse_charge_type,
          euPlnenie: invoice?.eu_plnenie,
          oss: invoice?.oss,
          ossKrajina: invoice?.oss ? invoice?.oss_country : null,
        },
        company?.country,
        ciselnikSVypnutymi(nastavenia) as any,
      );
  return String(
    kod(invoice?.pohoda_clenenie_dph) ||
      mimo ||
      (tuzemskePdp
        ? clenenieVydanejPdp(nastavenia, company)
        : invoice?.reverse_charge
          ? (nastavenia?.clenenieDphPdp ?? nastavenia?.clenenieDph)
          : nastavenia?.clenenieDph) ||
      "",
  );
}

/**
 * Členenie DPH položky (alebo riadku rozúčtovania) vydanej faktúry v Pohode:
 * vlastné, položka v prenesení dostane členenie pre prenesenie, inak členenie
 * hlavičky. Pohoda ho z hlavičky do položiek sama nedoplní.
 */
export function clenenieRiadkuVydanej(
  it: Riadok,
  invoice: Riadok,
  company: Riadok,
  nastavenia: Riadok | null | undefined,
  hlavicka: string,
): string {
  if (String(invoice?.type ?? "regular") === "proforma") return "";
  const pdpRiadok = !invoice?.reverse_charge && Boolean(it?.prenesenie);
  return kod(it?.pohoda_clenenie_dph) || (pdpRiadok ? clenenieVydanejPdp(nastavenia, company) : hlavicka);
}

/** Všetky členenia DPH, ktoré vydaná faktúra dostane v Pohode (hlavička aj riadky). */
export function cleneniaVydanejPrePohodu(
  invoice: Riadok,
  items: Riadok[],
  company: Riadok,
  nastavenia?: Riadok | null,
): string[] {
  const typ = String(invoice?.type ?? "regular");
  if (typ === "proforma") return [];
  const hlavicka = clenenieHlavickyVydanej(invoice, company, nastavenia);
  const rozuctovanie = isAccountingDocument(typ) ? platneRozuctovanieVystavenej(invoice as any, (items ?? []) as any[]) : [];
  const riadky: Riadok[] = rozuctovanie.length
    ? rozuctovanie.map((r: any) => ({ pohoda_clenenie_dph: r.clenenie }))
    : (items ?? []);
  const vsetky = [hlavicka, ...riadky.map((it) => clenenieRiadkuVydanej(it, invoice, company, nastavenia, hlavicka))];
  return [...new Set(vsetky.map(kod).filter(Boolean))];
}

/**
 * Členenie DPH, ktoré má firma v Pohode vypnuté (nie je v ponuke) — POHODA
 * ho pri importe potichu nahradí tuzemským UD (PALIERA: UDdod3, UDzahr;
 * overené naostro v POHODE SK 14404.8, 15. 11. 2026). `null` = v poriadku.
 */
export function prekazkaVypnutehoClenenia(
  invoice: Riadok,
  items: Riadok[],
  company: Riadok,
  nastavenia?: Riadok | null,
): string | null {
  const vypnute = new Set(((nastavenia?.vypnuteClenenia ?? []) as string[]).map((k) => kod(k).toUpperCase()).filter(Boolean));
  if (!vypnute.size) return null;
  const zle = cleneniaVydanejPrePohodu(invoice, items, company, nastavenia).find((c) => vypnute.has(c.toUpperCase()));
  if (!zle) return null;
  return `${invoice?.invoice_number ?? "?"} — členenie DPH ${zle} je v Pohode vypnuté (nie je v ponuke) — Pohoda by ho zmenila na tuzemské UD. Zapnite ho v Pohode (Nastavenie → Členenie DPH) alebo zvoľte iné.`;
}

/**
 * Prekážka stavu, nie obsahu: faktúra inej firmy a duplicita (ten istý doklad
 * dvakrát v evidencii). Tú neprebije ani potvrdenie pri ručnom exporte —
 * doklad by v Pohode bol dvakrát alebo v cudzej firme.
 */
export function prekazkaStavuDokladu(d: Riadok): string | null {
  const blocek = !d?._typPohody;
  const cislo = d?._povodneCislo || d?.document_number || (blocek ? "bloček" : "?");
  // Faktúra inej firmy (iný odberateľ) — kým človek nepotvrdí, že patrí tejto firme.
  if (d?._odberatelNesedi) return `${cislo} — ${DOVOD_CUDZIA}`;
  // eFaktúra čaká na schválenie alebo je odmietnutá dodávateľovi (FAK-689).
  if (d?._efakturaBlok) return `${cislo} — ${String(d._efakturaBlok)}`;
  // Duplicitný doklad (ten istý dvakrát v evidencii) — `oznacDuplicity` v duplicita-zauctovania.server.ts.
  if (d?._duplicita) return `${cislo} — ${String(d._duplicita)}`;
  return null;
}

/**
 * Obsahová prekážka (zlé DPH, chýbajúce členenie, kurz…) — pri ručnom
 * exporte len „Závažné“ upozornenie; prekážka stavu sem nepatrí.
 */
export function obsahovaPrekazkaDokladu(
  d: Riadok,
  company: Riadok,
  nastavenia?: Riadok | null,
): string | null {
  if (prekazkaStavuDokladu(d)) return null;
  return prekazkaDokladu(d, company, nastavenia);
}

/**
 * Dôvod, prečo prijatý doklad (prijatá faktúra v tvare `prijataAkoDoklad`
 * alebo bloček) do Pohody nesmie ísť — alebo `null`.
 */
export function prekazkaDokladu(
  d: Riadok,
  company: Riadok,
  nastavenia?: Riadok | null,
): string | null {
  const blocek = !d?._typPohody;
  const cislo = d?._povodneCislo || d?.document_number || (blocek ? "bloček" : "?");
  {
    const dovod = prekazkaStavuDokladu(d);
    if (dovod) return dovod;
  }
  {
    const dovod = prekazkaPoliPrijateho(d);
    if (dovod) return dovod;
  }
  const cz = krajinaDane(company?.country) === "CZ";
  const domaca = domacaMena(company?.country);
  const mena = String(d?.currency ?? domaca).toUpperCase() || domaca;
  if (mena !== domaca) {
    /*
      Bloček v cudzej mene si od 30. 10. 2026 pamätá kurz ECB/ČNB
      (`exchange_rate`) a ide do Pohody ako prijatá faktúra alebo interný
      doklad v cudzej mene. Hotovosť len cez pokladňu v tej istej mene: firma
      môže mať viac pokladní (tabuľka `pokladne`, mena + skratka pre Pohodu) —
      bloček v CZK z pokladne „HP CZK“ ide ako pokladničný doklad s jej
      skratkou a sumami v cudzej mene. Bez pokladne v mene dokladu (alebo bez
      jej skratky) by sa zapísal do domácej pokladne — zastaví sa.
    */
    if (blocek && String(d?.payment_method ?? "") === "hotovost") {
      const menaPokladne = String(menaPokladneDokladu(d as any, nastavenia as any) ?? domaca).toUpperCase();
      if (menaPokladne !== mena || !kodPokladneDokladu(d as any, nastavenia as any))
        return `${cislo} — hotovostný bloček v mene ${mena} — pokladňa dokladu v Pohode nie je v mene ${mena} (alebo nemá skratku) — vyberte pokladňu v mene ${mena} so skratkou pre Pohodu, inak ho zadajte ručne`;
    }
    const kurz = blocek ? Number(d?.exchange_rate) : Number(d?._kurz);
    if (!(kurz > 0))
      return blocek
        ? `${cislo} — bloček v mene ${mena} nemá kurz — otvorte ho a uložte znova, kurz sa doplní (bez kurzu pôjde do Pohody s kurzom 0 a sumy v domácej mene nebudú sedieť)`
        : `${cislo} — doklad v mene ${mena} nemá kurz — bez kurzu pôjde do Pohody s kurzom 0 a sumy v domácej mene nebudú sedieť`;
  }

  /*
    Prijatá zálohová faktúra nie je daňový doklad — ide bez DPH, členenia,
    KV aj predkontácie, takže kontroly zaúčtovania sa jej netýkajú.
  */
  if (!isAccountingDocument(d?._typPohody as string | undefined)) return null;

  /*
    Rozpis DPH na kontrole (audit 6. 11. 2026): oprava rozpisu či vyťaženie
    doklad označili (`na_kontrolu_dovod` „Rozpis DPH…“) a človek ho ešte
    nepotvrdil — s pochybnou DPH do Pohody nejde. eFaktúra zaradená do firmy
    (príznak bez dôvodu) sa netýka DPH a ide ďalej.
  */
  if (d?._rozpisNaKontrole === true || jeRozpisNaKontrole(d))
    return `${cislo} — ${DOVOD_ROZPIS_NA_KONTROLE}`;

  const krajina = krajinaDane(company?.country);
  const rozpis: { sadzba: number; zaklad: number; dph: number; pdp?: boolean }[] = Array.isArray(
    d?.vat_breakdown,
  )
    ? d.vat_breakdown
    : rozpisBlocku(d);
  for (const r of rozpis) {
    if (r?.pdp) continue;
    const s = Number(r?.sadzba ?? 0);
    if (!jeZnamaSadzba(s, krajina))
      return `${cislo} — ${DOVOD_ROZPIS_NA_KONTROLE} (DPH sa nedá priradiť k sadzbe, vychádza ${r2(s)} %) — rozpíšte DPH podľa sadzieb (alebo zadajte položky)`;
    const rucna =
      ((r as { dph_rucne?: unknown })?.dph_rucne === true || Boolean(d?.dph_rucne_potvrdene_at)) &&
      dphVHraniciRucnej(Number(r?.zaklad ?? 0), Number(r?.dph ?? 0), s);
    if (!dphSedi(Number(r?.zaklad ?? 0), Number(r?.dph ?? 0), s) && !rucna)
      return `${cislo} — DPH ${r2(Number(r?.dph ?? 0)).toFixed(2)} nesedí so základom ${r2(Number(r?.zaklad ?? 0)).toFixed(2)} pri sadzbe ${s} % — opravte rozpis DPH`;
  }
  if (Array.isArray(d?._polozkyPrijatej)) {
    for (const x of d._polozkyPrijatej) {
      if (x?.pdp) continue;
      if (!jeZnamaSadzba(Number(x?.sadzba ?? 0), krajina))
        return `${cislo} — položka „${String(x?.nazov ?? "").slice(0, 40)}“ má neštandardnú sadzbu ${x?.sadzba} % — opravte položky`;
    }
  }

  // Prenesenie (samozdanenie) — bez členenia pre prenesenie by ho Pohoda zaúčtovala ako bežný nákup.
  const vlastneClenenie = kod(d?.pohoda_clenenie_dph);
  const pdpPrijate = kod(nastavenia?.clenenieDphPdpPrijata);
  const pdpHlavicka = Boolean(d?._pdp) || rozpis.some((r) => r?.pdp);
  const pdpPolozky = Array.isArray(d?._polozkyPrijatej)
    ? d._polozkyPrijatej.filter((x: any) => x?.pdp && !kod(x?.clenenie))
    : [];
  /*
    Slovenská prijatá faktúra ide so samozdanením cez interné doklady
    (`samozdanenie-pohoda.ts`) — bez nastavenia firmy dostane systémové
    členenie POHODY SK (PDsluz, Priznanie DPH DDsluz/DDsl§69), ktoré je
    platné. Rovnako prijatý dobropis (Oprava priznania a odpočtu DPH).
    Prekážka ostáva pre bloček.
  */
  const samozdanenieInternymiDokladmi =
    krajinaDane(company?.country) === "SK" &&
    (d?._typPohody === "receivedInvoice" || d?._typPohody === "receivedCreditNotice");
  if (
    !cz &&
    !samozdanenieInternymiDokladmi &&
    (pdpHlavicka || pdpPolozky.length) &&
    !pdpPrijate &&
    !(vlastneClenenie && pdpHlavicka && !pdpPolozky.length)
  ) {
    return `${cislo} — prenesenie daňovej povinnosti bez členenia DPH pre samozdanenie — nastavte ho v Účtovníctvo → Predkontácie (Prijatá faktúra — prenesenie daňovej povinnosti)`;
  }

  // Členenie a KV musia patriť prijatým dokladom (UD či A.1 na prijatej nie).
  const podlaKategorie = nastavenia?.podlaKategorie?.[String(d?.category ?? "")];
  const rozuctovanie: Riadok[] = Array.isArray(d?.rozuctovanie) ? d.rozuctovanie : [];
  const ucinneClenenie =
    vlastneClenenie ||
    kod(podlaKategorie?.clenenie) ||
    (blocek ? kod(nastavenia?.clenenieDphDoklady) : "") ||
    kod(nastavenia?.clenenieDphPrijata);
  {
    const dovod = prekazkaClenenia(
      "prijate",
      [
        ucinneClenenie,
        ...rozuctovanie.map((r) => r?.clenenie),
        ...(Array.isArray(d?._polozkyPrijatej)
          ? d._polozkyPrijatej.map((x: any) => x?.clenenie)
          : []),
      ],
      [d?.kv_clenenie, ...rozuctovanie.map((r) => r?.kv)],
    );
    if (dovod) return `${cislo} — ${dovod}`;
  }

  // Neplatiteľ si DPH neodpočíta — doklad s odpočtom by išiel do priznania.
  if (
    jeNeplatitel(company, denPlatitelstva(d ?? {})) &&
    !pdpHlavicka &&
    d?.odpocet !== false &&
    kod(d?.kv_clenenie) !== "X" &&
    !jeNezahrnovat(ucinneClenenie) &&
    rozpis.some((r) => !r?.pdp && Math.abs(Number(r?.dph ?? 0)) > 0.005)
  )
    return `${cislo} — ${DOVOD_NEPLATITEL_PRIJATY}`;

  /*
    Zaúčtovaná prijatá faktúra musí mať predkontáciu aj členenie. Prijatý
    daňový doklad k platbe nie: náhradná predkontácia prijatých faktúr je
    nákladová a export ju nepoužije (interný doklad ide len s vlastnou, inak
    bez nej — ako vystavený daňový doklad k platbe); upozorní `varovanieDokladu`.
  */
  if (d?._zauctovane && d?._typPohody !== TYP_POHODY_PRIJATY_DANOVY) {
    const podlaKat = nastavenia?.podlaKategorie?.[String(d?.category ?? "")];
    const rozuct = Array.isArray(d?.rozuctovanie) ? d.rozuctovanie : [];
    const rozuctovane = (pole: string) =>
      rozuct.length > 0 && rozuct.every((r: any) => kod(r?.[pole]));
    const pk =
      kod(d?.pohoda_predkontacia) ||
      kod(podlaKat?.predkontacia) ||
      kod(nastavenia?.predkontaciaPrijata) ||
      (rozuctovane("predkontacia") ? "x" : "");
    if (!pk) return `${cislo} — zaúčtovaná bez predkontácie — doplňte ju v zaúčtovaní`;
    // To isté pravidlo ako pri zaúčtovaní (clenenie-zauctovania.ts).
    const cl = clenenieZauctovania({
      naDoklade: vlastneClenenie,
      kategoria: podlaKat?.clenenie,
      predvolene: nastavenia?.clenenieDphPrijata,
      rozuctovanie: rozuct,
    }).kod;
    if (!cl) return `${cislo} — zaúčtovaná bez členenia DPH — doplňte ho v zaúčtovaní`;
  }

  // Hotovostný bloček ako pokladničný doklad potrebuje pokladňu Pohody.
  if (
    blocek &&
    nastavenia?.blockyPodlaPlatby &&
    String(d?.payment_method ?? "") === "hotovost" &&
    !d?.vyuctovanie_id &&
    !kodPokladneDokladu(d, nastavenia as any)
  ) {
    return `${cislo} — hotovostný bloček bez pokladne pre Pohodu — nastavte skratku pokladne v Účtovníctvo → Prepojenie s Pohodou`;
  }
  return null;
}

/**
 * Upozornenie (doklad sa nezastaví) pri prijatej faktúre: záväzkový kód
 * v rozúčtovaní (`varovanieZavazku`) alebo predkontácia, ktorú číselník
 * Pohody nepozná (`varovanieNeznamehoKodu`).
 */
export function varovanieDokladu(
  d: Riadok,
  nastavenia?: Riadok | null,
  company?: Riadok | null,
): string | null {
  return (
    varovanieCislaZMailu(d) ??
    varovaniePrijatehoDanoveho(d) ??
    varovanieZavazku(d, nastavenia) ??
    varovanieNeznamehoKodu(d, nastavenia) ??
    varovanieKvPrijatej(d, company)
  );
}

/** Upozornenie pri prijatom daňovom doklade k platbe bez vlastnej predkontácie. */
export const VAROVANIE_DANOVY_BEZ_PREDKONTACIE =
  "Daňový doklad k poskytnutej platbe nemá predkontáciu (napr. 343/314) — v Pohode ho zaúčtujte ručne";

/**
 * Prijatý daňový doklad k platbe ide do Pohody ako interný doklad len
 * s vlastnou predkontáciou (náhradná predkontácia prijatých faktúr je
 * nákladová). Bez nej ide bez predkontácie — doklad sa nezastaví.
 */
export function varovaniePrijatehoDanoveho(d: Riadok): string | null {
  if (d?._typPohody !== TYP_POHODY_PRIJATY_DANOVY) return null;
  if (kod(d?.pohoda_predkontacia)) return null;
  const cislo = kod(d?._povodneCislo || d?.document_number) || "?";
  return `${cislo} — ${VAROVANIE_DANOVY_BEZ_PREDKONTACIE}`;
}

/**
 * Prijatá faktúra z mailu, ktorej číslo je predmet mailu („Fwd: FW:
 * Dožiadanie…“) alebo náhrada „bez čísla“ — do Pohody by išla s nezmyselným
 * číslom dodávateľa a kontrolný výkaz by ju nespároval.
 */
export function varovanieCislaZMailu(d: Riadok): string | null {
  if (!d?._typPohody) return null;
  const cislo = kod(d?._povodneCislo || d?.document_number);
  if (vyzeraAkoPredmetMailu(cislo))
    return `${cislo} — číslo faktúry je predmet e-mailu, nie číslo dodávateľa — opravte ho podľa faktúry`;
  if (/^bez [čc][íi]sla$/i.test(cislo))
    return `${cislo} — prijatá faktúra nemá číslo dodávateľa — doplňte ho podľa faktúry`;
  return null;
}

/**
 * Predkontácia prijatej faktúry, ktorú číselník Pohody v agende Prijaté
 * faktúry nemá (test 30. 10.: pravidlo uložilo názov „Nákup materiálu“
 * namiesto kódu „7“ a automat podľa neho faktúru zaúčtoval). Pohoda kód pri
 * importe nenájde. Kontroluje sa len pri firme s načítaným číselníkom
 * (`nastavenia.predkontaciePrijatych` — kódy agendy Prijaté faktúry a ručne
 * pridané bez agendy); záväzkové kódy hlási `varovanieZavazku`.
 */
function varovanieNeznamehoKodu(d: Riadok, nastavenia?: Riadok | null): string | null {
  // Interný doklad (prijatý daňový doklad k platbe) má kódy z inej agendy.
  if (!d?._typPohody || d._typPohody === TYP_POHODY_PRIJATY_DANOVY) return null;
  const zname: string[] = Array.isArray(nastavenia?.predkontaciePrijatych)
    ? nastavenia.predkontaciePrijatych.map((x: unknown) => kod(x))
    : [];
  if (!zname.length) return null;
  const zavazkove = new Set<string>(
    Array.isArray(nastavenia?.zavazkovePredkontacie)
      ? nastavenia.zavazkovePredkontacie.map((x: unknown) => kod(x))
      : [],
  );
  const podlaKat = nastavenia?.podlaKategorie?.[String(d?.category ?? "")];
  const rozuctovanie: Riadok[] = Array.isArray(d?.rozuctovanie) ? d.rozuctovanie : [];
  const kody = [
    kod(d?.pohoda_predkontacia) ||
      kod(podlaKat?.predkontacia) ||
      kod(nastavenia?.predkontaciaPrijata),
    ...rozuctovanie.map((r) => kod(r?.predkontacia)),
  ].filter(Boolean);
  // Dvojica účtov, ktorú export preloží na skratku (číselník Pohody, nastavenia exportu), je v poriadku.
  const mapa = nastavenia?.mapaPredkontacii as MapaPredkontaciiPohody | null | undefined;
  const prelozi = (k: string) =>
    Boolean(mapa) && ["ciselnik", "nastavenia"].includes(skratkaPredkontacie(k, mapa!).zdroj);
  const nezname = [...new Set(kody.filter((k) => !zname.includes(k) && !zavazkove.has(k) && !prelozi(k)))];
  if (!nezname.length) return null;
  const cislo = d?._povodneCislo || d?.document_number || "?";
  return `${cislo} — predkontácia ${nezname.map((k) => `„${k}“`).join(", ")} nie je v číselníku Pohody pre prijaté faktúry — Pohoda ju pri importe nenájde; vyberte kód z číselníka alebo ho v Pohode založte`;
}

/**
 * Rozúčtovanie prijatej faktúry používa predkontáciu, ktorú firma má len
 * v agende Ostatné záväzky. Faktúra ide do Pohody ako prijatá faktúra
 * (o agende rozhoduje kód hlavičky), takže taký kód v riadku Pohoda v agende
 * Prijaté faktúry nenájde a riadok zaúčtuje zle. Zoznam kódov je
 * `nastavenia.zavazkovePredkontacie` (`zavazkoveKody`).
 */
function varovanieZavazku(d: Riadok, nastavenia?: Riadok | null): string | null {
  if (!d?._typPohody) return null; // len prijaté faktúry
  const zavazkove: string[] = Array.isArray(nastavenia?.zavazkovePredkontacie)
    ? nastavenia.zavazkovePredkontacie.map((x: unknown) => kod(x))
    : [];
  if (!zavazkove.length) return null;
  const rozuctovanie: Riadok[] = Array.isArray(d?.rozuctovanie) ? d.rozuctovanie : [];
  if (!rozuctovanie.length) return null;
  const podlaKat = nastavenia?.podlaKategorie?.[String(d?.category ?? "")];
  const hlavicka =
    kod(d?.pohoda_predkontacia) ||
    kod(podlaKat?.predkontacia) ||
    kod(nastavenia?.predkontaciaPrijata);
  // Hlavička so záväzkovým kódom → celý doklad ide ako záväzok, riadky sedia.
  if (hlavicka && zavazkove.includes(hlavicka)) return null;
  const zle = [
    ...new Set(rozuctovanie.map((r) => kod(r?.predkontacia)).filter((k) => zavazkove.includes(k))),
  ];
  if (!zle.length) return null;
  const cislo = d?._povodneCislo || d?.document_number || "?";
  return `${cislo} — rozúčtovanie používa predkontáciu ${zle.map((k) => `„${k}“`).join(", ")} len z agendy Ostatné záväzky — faktúra ide do Pohody ako prijatá faktúra a tam kód nenájde; založte ho aj pre Prijaté faktúry alebo vyberte iný`;
}

/** Číslo dokladu z textu dôvodu („číslo — dôvod“). */
export const cisloZDovodu = (d: string) => String(d).split(" — ")[0];

/**
 * Identifikátor dokladu v dávke (`dataPackItem id`).
 *
 * Pohoda kontroluje duplicitu podľa `id` balíka a položky (data.xsd) — opravený
 * doklad pod tým istým `id` by odmietla ako už naimportovaný. Každé vrátenie
 * z Pohody preto zvýši `pohoda_verzia` a doklad odíde ako `id-verzia`;
 * odpoveď Pohody sa mapuje späť cez `holeId` (konektor) / `holeIdDokladu`.
 */
export function idDokladuPohody(id: unknown, verzia: unknown): string {
  const v = Math.trunc(Number(verzia) || 0);
  return `${String(id ?? "")}${v > 0 ? `-${v}` : ""}`;
}

/** `id` dokladu bez verzie opravy. */
export function holeIdDokladu(id: string): string {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-\d+)?$/i.exec(
    String(id),
  );
  return m ? m[1] : String(id);
}

/** Text upozornenia pri daňovom doklade k platbe bez predkontácie (aj v detaile dokladu). */
export const NASTAVTE_PREDKONTACIU_ZALOHY = "Nastavte predkontáciu pre daňové doklady k platbe";

/** Opravná faktúra (dobropis, ťarchopis, oprava § 25a) — KV C.1, nie A.2. */
const jeOpravnaVydana = (inv: Riadok) =>
  inv?.type === "credit_note" || inv?.type === "debit_note" || Boolean(kod(inv?.opravuje_fakturu_id));

/** Položky v prenesení, ktoré do KV pôjdu s kódom sekcie (A2 / C1) — nie s vlastným podkódom. */
function bezPodkoduKv(
  invoice: Riadok,
  items: Riadok[],
  company: Riadok,
  sekcia: "A2" | "C1",
): boolean {
  if (krajinaDane(company?.country) === "CZ" || invoice?.type === "proforma") return false;
  const druh = invoice?.pdp_druh;
  const opravna = jeOpravnaVydana(invoice);
  if ((sekcia === "C1") !== opravna) return false;
  // Kód, ktorý export pošle: všeobecný (alebo prázdny = automatika dá všeobecný).
  const vseobecny = (v: unknown) => !kod(v) || kod(v).toUpperCase() === sekcia;
  if (jeTuzemskePdp(invoice, company)) {
    if (!vseobecny(invoice?.kv_clenenie)) return false;
    return !pismenoPreneseniaKv(druh, items);
  }
  if (opravna || !maPdpPolozky(invoice, items)) return false;
  const pdp = (items ?? []).filter((it) => it?.prenesenie);
  // Ručné „nezahŕňať“ na faktúre vypne KV aj na položkách.
  if (kvSekcia(invoice?.kv_clenenie) === "X") return false;
  const zFaktury = pismenoPreneseniaKv(druh, pdp);
  // Ručný podkód na faktúre (A2SP…) prejde aj na položky bez vlastného KV.
  const podkodFaktury = kod(invoice?.kv_clenenie).toUpperCase();
  if (podkodFaktury.startsWith(sekcia) && podkodFaktury.length > sekcia.length) return false;
  return pdp.some((it) => vseobecny(it?.kv_clenenie) && !(pismenoPreneseniaKv(druh, [it]) ?? zFaktury));
}

/**
 * Faktúra v tuzemskom prenesení by išla do KV ako všeobecné „A2“ — číselník
 * KV Pohody má len podkódy podľa písmena § 69 ods. 12 (A2SP stavebné práce,
 * A2CN obilniny a kovy, A2MT mobilné telefóny, A2IO integrované obvody).
 * Písmeno je druh prenesenia na faktúre, inak odhad z colných kódov položiek.
 */
export function prekazkaKvPrenesenia(invoice: Riadok, items: Riadok[], company: Riadok): string | null {
  if (!bezPodkoduKv(invoice, items, company, "A2")) return null;
  return `${kod(invoice?.invoice_number) || "?"} — ${DOVOD_KV_BEZ_PODKODU}`;
}

export const DOVOD_KV_BEZ_PODKODU =
  "doplňte druh prenesenia (písmeno § 69 ods. 12) — KV A.2 vyžaduje podkód (A2SP stavebné práce, A2CN obilniny/kovy, A2MT mobilné telefóny, A2IO integrované obvody)";

/**
 * Opravná faktúra v prenesení bez písmena § 69 ods. 12 ide do KV ako
 * všeobecné C1 — správne pri stavebných prácach, pri tovaroch f) až i) patrí
 * podkód C1CN, C1MT, C1IO. Upozornenie (doklad sa nezastaví).
 */
export function varovanieKvVydanej(invoice: Riadok, items: Riadok[], company: Riadok): string | null {
  if (!bezPodkoduKv(invoice, items, company, "C1")) return null;
  return `${kod(invoice?.invoice_number) || "?"} — opravná faktúra v prenesení bez druhu prenesenia ide do KV ako C1 — pri tovaroch § 69 ods. 12 písm. f) až i) doplňte druh prenesenia (podkód C1CN, C1MT, C1IO)`;
}

/**
 * Daňový doklad k prijatej platbe bez predkontácie — do Pohody by išiel
 * s „Neviem“. Náhrada predkontáciou faktúr (tržby) sa zámerne nepoužije:
 * zo zálohy sa účtuje len daň (`resolveVatClassification`).
 */
export function varovanieDokladuKPlatbe(inv: Riadok, nastavenia?: Riadok | null): string | null {
  if (inv?.type !== "advance_payment") return null;
  if (kod(inv?.pohoda_predkontacia) || kod(nastavenia?.predkontaciaZaloha)) return null;
  return `${kod(inv?.invoice_number) || "?"} — ${NASTAVTE_PREDKONTACIU_ZALOHY} (Účtovníctvo → Predkontácie → Predkontácia – daňový doklad k platbe), alebo ju vyberte v detaile dokladu`;
}
