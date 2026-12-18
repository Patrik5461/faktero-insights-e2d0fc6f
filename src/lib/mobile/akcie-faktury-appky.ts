/**
 * Čo sa dá s vystavenou faktúrou robiť v telefóne a ako sa ukáže v zozname.
 *
 * Čisté funkcie bez Reactu — obrazovka `VystaveneFaktury` len ukáže, čo z nich
 * vyjde, a testy ich držia bez prehliadača.
 *
 * Oproti webu (`lib/faktero/akcie-faktury.ts`) je appka prísnejšia pri mazaní
 * (Patrik 18. 12. 2026): zmazať sa dá len koncept a vystavená faktúra, ktorá
 * ešte nikam neodišla (e-mailom, eFaktúrou ani „iným spôsobom“). Mazanie
 * uvoľní číslo pre ďalšiu faktúru — faktúra, ktorú už má odberateľ v ruke, sa
 * preto **stornuje**, nie maže.
 */
import { jeOtvorena, jePoSplatnosti, jeZapocitatelny, sucetDokladov } from "@/lib/faktero/faktury-sumy";
import { jeVZamknutomObdobi } from "@/lib/faktero/zamok-obdobia";
import type { StavEfaktury } from "@/lib/faktero/efaktura/stav-efaktury";
import type { Kluc } from "./preklady";

export type FakturaAppky = {
  status: string | null;
  type?: string | null;
  issue_date?: string | null;
  delivery_date?: string | null;
  datum_dph?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  sent_at?: string | null;
  deleted_at?: string | null;
  /** Odovzdaná do Pohody (alebo iného programu) — mení sa až po vrátení na webe. */
  exported_at?: string | null;
  /** Uzavreté obdobie firmy (`companies.locked_until`). */
  locked_until?: string | null;
  efaktura?: StavEfaktury | null;
};

/** Odišla faktúra eFaktúrou? Zlyhané odoslanie sa nepočíta. */
export function odislaEfakturou(f: Pick<FakturaAppky, "efaktura">): boolean {
  return !!f.efaktura && f.efaktura.stav !== "zlyhala";
}

/** Je faktúra v uzavretom období firmy (meniť sumy, dátumy, stornovať ani mazať sa nedá)? */
export function jeZamknuta(f: FakturaAppky): boolean {
  return jeVZamknutomObdobi("invoices", f as never, f.locked_until);
}

export type AkcieFakturyAppky = {
  /** Mäkké zmazanie — len koncept a vystavená, ktorá ešte neodišla. */
  zmazat: boolean;
  /** Storno namiesto zmazania pri odoslanej, uhradenej alebo odovzdanej faktúre. */
  stornovat: boolean;
  /** „Označiť ako uhradenú“ — koncept treba najprv vystaviť, storno sa neuhrádza. */
  uhradena: boolean;
  neuhradena: boolean;
  /** „Odoslané iným spôsobom“ — len vystavená, ešte neodoslaná. */
  odoslaneInak: boolean;
  /** E-mailom sa nedá poslať stornovaná (ako na webe). */
  email: boolean;
  /** Upomienka — po splatnosti, nie pri daňovom doklade k platbe ani dobropise. */
  upomienka: boolean;
};

export function akcieFakturyAppky(f: FakturaAppky, dnes: string): AkcieFakturyAppky {
  const s = f.status ?? "";
  const zivy = !f.deleted_at;
  const zamknuta = jeZamknuta(f);
  const odisla = !!f.sent_at || s === "sent" || odislaEfakturou(f);
  const stavomNaZmazanie = s === "draft" || (s === "issued" && !odisla);
  const zmazat = zivy && stavomNaZmazanie && !f.exported_at && !zamknuta;
  const stornovat = zivy && s !== "draft" && s !== "cancelled" && !zmazat && !zamknuta;
  const otvorena = s === "issued" || s === "sent";
  const poSplatnosti = otvorena && !!f.due_date && f.due_date < dnes && !f.paid_at;
  return {
    zmazat,
    stornovat,
    uhradena: zivy && otvorena,
    neuhradena: zivy && s === "paid",
    odoslaneInak: zivy && s === "issued" && !f.sent_at,
    email: zivy && s !== "cancelled",
    upomienka:
      zivy && poSplatnosti && f.type !== "advance_payment" && f.type !== "credit_note",
  };
}

/** Odznak typu dokladu v zozname aj detaile; bežná faktúra (a ťarchopis) bez odznaku. */
export function typDokladu(type: string | null | undefined): Kluc | null {
  if (type === "proforma") return "faktury.typ.zalohova";
  if (type === "advance_payment") return "faktury.typ.dokladKPlatbe";
  if (type === "credit_note") return "faktury.typ.dobropis";
  return null;
}

type RiadokZoznamu = {
  status: string | null;
  type?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  deleted_at?: string | null;
};

/**
 * Patrí faktúra medzi „Neuhradené“? Rovnako ako Prehľad (`jeOtvorena`) —
 * koncept, storno, dobropis a daňový doklad k platbe nie sú pohľadávka.
 * Navyše neuhradená **zálohová** faktúra: na tú sa tiež čaká, v zozname
 * nesie odznak „Zálohová“ (do súčtov Prehľadu nejde, lebo nie je plnenie).
 */
export function jeNeuhradenaVZozname(f: RiadokZoznamu): boolean {
  if (jeOtvorena(f)) return true;
  return (
    f.type === "proforma" &&
    !f.deleted_at &&
    (f.status === "issued" || f.status === "sent") &&
    !f.paid_at
  );
}

/** „Po splatnosti“ v zozname — neuhradená (vrátane zálohovej) so splatnosťou pred dneškom. */
export function jePoSplatnostiVZozname(f: RiadokZoznamu, dnes: string): boolean {
  if (jePoSplatnosti(f, dnes)) return true;
  return f.type === "proforma" && jeNeuhradenaVZozname(f) && !!f.due_date && f.due_date < dnes;
}

export type HlavickaMesiaca = {
  /** Koľko faktúr je v súčte (len tie, ktoré sa sčítavajú). */
  pocet: number;
  /** Súčet; `null`, keď sú sčítavané faktúry v rôznych menách. */
  spolu: number | null;
  mena: string | null;
  /** Koncepty, storná, zálohové a doklady k platbe — v zozname sú, v súčte nie. */
  mimo: number;
};

/**
 * Hlavička mesiaca „N × · suma“. Počet zodpovedá tomu, čo je v súčte —
 * zálohová faktúra, daňový doklad k platbe, koncept a storno sa nesčítavajú,
 * tak sa ani nepočítajú; koľko ich je, povie `mimo`. Dobropis sa počíta
 * (odpočíta sa). Pri rôznych menách sa nesčítava, ostane len počet.
 */
export function hlavickaMesiaca(
  riadky: (RiadokZoznamu & { total: unknown; currency: string | null })[],
): HlavickaMesiaca {
  const vSucte = riadky.filter((f) => jeZapocitatelny(f));
  const meny = new Set(vSucte.map((f) => f.currency || "EUR"));
  const jednaMena = meny.size === 1;
  return {
    pocet: vSucte.length,
    spolu: jednaMena ? sucetDokladov(vSucte as any, "total") : null,
    mena: jednaMena ? [...meny][0] : null,
    mimo: riadky.length - vSucte.length,
  };
}

/**
 * Názov súboru PDF z čísla dokladu. Číslo môže obsahovať „/“ (2026/001) a iné
 * znaky, ktoré súborový systém neznesie — Android aj iOS by zápis odmietli
 * alebo by z lomky spravili priečinok.
 */
export function nazovSuboruPdf(cislo: string | null | undefined, zaloha = "doklad"): string {
  const cisty = String(cislo ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 100);
  return `${cisty || zaloha}.pdf`;
}
