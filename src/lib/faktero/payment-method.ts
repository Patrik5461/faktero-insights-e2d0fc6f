/** Shared payment-method codes + Slovak labels (UI, PDF, API) a ich kódy v exportoch. */
/*
  Čo sa dá vybrať na vydanom doklade. Každý kód musí mať ekvivalent vo
  všetkých exportoch (Pohoda, ISDOC, UBL/EN 16931 — eFaktúra, XRechnung,
  ZUGFeRD) — preto sú prevody nižšie v tomto module a test
  `payment-method.test.ts` stráži, že žiadny nechýba.

  `online` = platba cez platobnú bránu firmy (napr. e-shop, Comgate, Stripe),
  nie GoPay Fakteru — ten slúži len na predplatné Fakteru a odberateľom firmy
  sa nič cez neho neplatí. Starší kód `gopay` sa číta ako `online`.
*/
export const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bankový prevod" },
  { value: "card", label: "Karta" },
  { value: "cash", label: "Hotovosť" },
  { value: "cod", label: "Dobierka" },
  { value: "compensation", label: "Zápočet" },
  { value: "online", label: "Platba online (platobná brána)" },
  { value: "paypal", label: "PayPal" },
  { value: "advance", label: "Uhradené zálohou" },
] as const;

export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number]["value"];

const LABELS: Record<string, string> = {
  bank_transfer: "Bankový prevod",
  transfer: "Bankový prevod",
  prevod: "Bankový prevod",
  card: "Karta",
  karta: "Karta",
  credit_card: "Karta",
  cash: "Hotovosť",
  hotovost: "Hotovosť",
  cod: "Dobierka",
  dobierka: "Dobierka",
  compensation: "Zápočet",
  zapocet: "Zápočet",
  offset: "Zápočet",
  online: "Platba online (platobná brána)",
  gopay: "Platba online (platobná brána)",
  paypal: "PayPal",
  advance: "Uhradené zálohou",
  zaloha: "Uhradené zálohou",
};

export function paymentMethodLabel(code?: string | null): string {
  if (!code) return "—";
  return LABELS[String(code).toLowerCase()] ?? String(code);
}

/** Normalizes free-form/legacy input to a canonical code (used by the API). */
export function normalizePaymentMethod(code?: string | null): string {
  if (!code) return "bank_transfer";
  const k = String(code).toLowerCase();
  if (k === "transfer" || k === "prevod") return "bank_transfer";
  if (k === "karta" || k === "credit_card") return "card";
  if (k === "hotovost") return "cash";
  if (k === "dobierka") return "cod";
  if (k === "offset" || k === "zapocet") return "compensation";
  if (k === "zaloha") return "advance";
  if (k === "gopay") return "online";
  return k;
}

/**
 * Spôsob úhrady slovom v jazyku rozhrania — pre export do Excelu, kde kód
 * (`bank_transfer`, `hotovost`) nikomu nič nepovie. Prázdny = prázdna bunka.
 * Bločky majú vlastné kódy (`hotovost`, `karta`, `prevod`), `LABELS` pozná oboje.
 */
export function uhradaSlovom(
  code: string | null | undefined,
  t: (text: string) => string,
): string | null {
  if (!code) return null;
  return t(paymentMethodLabel(code));
}

/*
  ── Prevody do exportov ──────────────────────────────────────────────────
*/

/**
 * Forma úhrady v Pohode (`typ:paymentType`, enum v type.xsd: draft, cash,
 * postal, delivery, creditcard, advance, encashment, cheque, compensation).
 * Naše hodnoty sa v priebehu času menili (`prevod` aj `bank_transfer`) a
 * bločky/prijaté majú slovenské kódy, preto sú tu všetky; neznáme padne na
 * príkaz. Platobná brána aj PayPal sú v Pohode „Platobnou kartou“ — Pohoda
 * inú elektronickú platbu nepozná a obe sa vyrovnávajú cez sprostredkovateľa
 * rovnako ako karta.
 */
const POHODA_FORMY: Record<string, string> = {
  bank_transfer: "draft",
  prevod: "draft",
  transfer: "draft",
  cash: "cash",
  hotovost: "cash",
  card: "creditcard",
  karta: "creditcard",
  online: "creditcard",
  gopay: "creditcard",
  paypal: "creditcard",
  cod: "delivery",
  dobierka: "delivery",
  compensation: "compensation",
  zapocet: "compensation",
  inkaso: "encashment",
  encashment: "encashment",
  zaloha: "advance",
  advance: "advance",
};

export function pohodaFormaUhrady(kod: string | null | undefined): string {
  return POHODA_FORMY[String(kod ?? "")] ?? "draft";
}

/**
 * Kód spôsobu platby v ISDOC 6 (`PaymentMeansCodeType`: 10 hotovosť, 20 šek,
 * 31 kreditná transakcia, 42 prevod na účet, 48 karta, 49 inkaso, 50 dobierka,
 * 97 zaúčtovanie medzi partnermi). ISDOC kód pre platobnú bránu ani PayPal
 * nemá — najbližšia je karta (48), rovnako ako v Pohode. Úhrada zálohou je
 * vyrovnanie medzi partnermi (97), rovnako ako zápočet. Neznámy kód = prevod.
 */
export function isdocKodPlatby(kod: string | null | undefined): number {
  const k = String(kod ?? "").toLowerCase();
  if (k === "cash" || k === "hotovost") return 10;
  if (["card", "karta", "credit_card", "online", "gopay", "paypal"].includes(k)) return 48;
  if (k === "cod" || k === "dobierka") return 50;
  if (["compensation", "zapocet", "offset", "advance", "zaloha"].includes(k)) return 97;
  return 42;
}

/**
 * Kód spôsobu úhrady UNCL 4461 (BT-81) pre UBL/CII — eFaktúra, XRechnung,
 * ZUGFeRD. Prevod: 58 (SEPA) na IBAN, inak 30. Hotovosť 10, karta 48,
 * platobná brána aj PayPal 68 („Online payment service“), zápočet aj úhrada
 * zálohou 97 („Clearing between partners“ — UNCL 4461 kód pre zálohu nemá,
 * suma sa vyrovná započítaním u partnera). Dobierka vlastný kód nemá; kuriér
 * od odberateľa vyberá hotovosť, preto 10 — `ZZZ` (dohodnutý) by prijímajúce
 * programy nerozpoznali vôbec.
 */
export function ublKodPlatby(kod: string | null | undefined, iban?: string | null): string {
  const k = String(kod ?? "").toLowerCase();
  if (k === "cash" || k === "hotovost" || k === "cod" || k === "dobierka") return "10";
  if (k === "card" || k === "karta" || k === "credit_card") return "48";
  if (k === "online" || k === "gopay" || k === "paypal") return "68";
  if (["compensation", "zapocet", "offset", "advance", "zaloha"].includes(k)) return "97";
  const cisty = String(iban ?? "")
    .replace(/\s+/g, "")
    .toUpperCase();
  return cisty && /^[A-Z]{2}/.test(cisty) ? "58" : "30";
}

/** Je UBL kód prevodom na účet (vtedy patrí do XML aj IBAN — BR-50/BR-61)? */
export function ublJePrevod(kodUbl: string): boolean {
  return kodUbl === "58" || kodUbl === "30";
}

/**
 * Má na doklade zmysel platobný QR (PAY by square / SPD) a výzva platiť na
 * účet? Pri dobierke, zápočte, úhrade zálohou, bráne a PayPale nie —
 * odberateľ by podľa QR zaplatil druhýkrát. Hotovosť a karta ostávajú ako
 * doteraz (QR sa kreslí, keď je IBAN a suma).
 */
export function platbaNaUcetQrom(kod: string | null | undefined): boolean {
  const k = String(kod ?? "").toLowerCase();
  return ![
    "cod",
    "dobierka",
    "compensation",
    "zapocet",
    "offset",
    "advance",
    "zaloha",
    "online",
    "gopay",
    "paypal",
  ].includes(k);
}

/**
 * Úhrada, ktorá sa na bankovom účte firmy ako prijatá platba k faktúre
 * neobjaví — nie je čo párovať (ikonka banky, „nenájdená platba“). Dobierka
 * áno: kuriér ju na účet pošle (často súhrnne), preto sa hľadá.
 */
export const VYDANA_BEZ_PLATBY_NA_UCET = new Set([
  "cash",
  "card",
  "compensation",
  "online",
  "paypal",
  "advance",
]);
