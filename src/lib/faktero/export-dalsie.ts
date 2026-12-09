/**
 * Ďalšie formáty účtovného exportu.
 *
 * Pohoda, Omega a Money majú vlastné natívne súbory (v `export.server.ts`).
 * Zvyšok trhu — ABRA Flexi, MRP, Premier, Helios, Alfa, Excel u účtovníčky —
 * berie buď ISDOC, alebo obyčajnú tabuľku. Tieto dva formáty preto pokrývajú
 * všetko ostatné, čo firma stretne.
 *
 * Sumy sa berú z dokladu, nie z položiek: hlavička už obsahuje zľavu na
 * doklad aj zaokrúhlenie, kým súčet riadkov nie.
 *
 * Dobropis je v databáze uložený kladne a za opravný ho označuje `type`
 * (rovnako to má Pohoda aj Omega). Každý formát, ktorý sumy sčítava, mu preto
 * musí sám otočiť znamienko — inak účtovníčke dobropis výnosy zvýši.
 */

import { bezZakazanychXml } from "@/lib/bezpecny-text";
import { bezVzorca } from "@/lib/bezpecny-text";
import { vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { domacaMena, domacejZaJednotku, kurzZaMnozstvo } from "./kurzy";
import {
  polozkyOdpoctu,
  prekazkaOdpoctu,
  sumaOdpoctov,
  suhrnOdpoctov,
  type OdpocetZalohy,
} from "./zalohy-odpocty";
import { riadkySoZlavou } from "./zlavy";
import { kodStatu } from "./company-autofill";
import { zoradSadzby } from "./vat-rates";
import { priehradkySadzieb, tuzemskePrenesenie } from "./rozpis-dph-exportu";

export type RiadokFaktury = {
  invoice_number?: unknown;
  type?: unknown;
  issue_date?: unknown;
  delivery_date?: unknown;
  due_date?: unknown;
  currency?: unknown;
  variable_symbol?: unknown;
  constant_symbol?: unknown;
  specific_symbol?: unknown;
  payment_method?: unknown;
  customer_name?: unknown;
  customer_ico?: unknown;
  customer_dic?: unknown;
  customer_ic_dph?: unknown;
  customer_street?: unknown;
  customer_city?: unknown;
  customer_zip?: unknown;
  customer_country?: unknown;
  subtotal?: unknown;
  vat_total?: unknown;
  total?: unknown;
  discount_total?: unknown;
  reverse_charge?: unknown;
  notes?: unknown;
  intro_note?: unknown;
  exchange_rate?: unknown;
  subtotal_eur?: unknown;
  vat_total_eur?: unknown;
  total_eur?: unknown;
};

export type PolozkaFaktury = {
  name?: unknown;
  quantity?: unknown;
  unit?: unknown;
  unit_price?: unknown;
  vat_rate?: unknown;
  subtotal?: unknown;
  vat_amount?: unknown;
  total?: unknown;
};

const cislo = (h: unknown): number => {
  const n = Number(h);
  return Number.isFinite(n) ? n : 0;
};

const dve = (h: unknown): string => cislo(h).toFixed(2);

/** Desatinná čiarka a bodkočiarka ako oddeľovač — tak to číta slovenský Excel. */
const dveSk = (h: unknown): string => dve(h).replace(".", ",");

/**
 * Kurz s desatinnou čiarkou a s presnosťou, akú má doklad (ECB 4 miesta,
 * ČNB 3, prepočet až 6) — aspoň dve miesta. Zaokrúhlenie na dve by z 1,1377
 * USD urobilo 1,14 a prepočet v Exceli by sa rozišiel so „Celkom v EUR“.
 */
export function kurzSk(h: unknown): string {
  const k = Number(h);
  if (!Number.isFinite(k) || k <= 0) return "";
  const [cele, des = ""] = (Math.round(k * 1e6) / 1e6).toFixed(6).split(".");
  return `${cele},${des.replace(/0+$/, "").padEnd(2, "0")}`;
}

const text = (h: unknown): string => String(h ?? "").trim();

/** Text do CSV: bodkočiarka, úvodzovka ani nový riadok nesmú rozbiť riadok. */
function csvPole(h: unknown): string {
  const s = bezVzorca(text(h).replace(/\r?\n/g, " "));
  return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Dobropis znižuje výnos, ale v databáze má kladné sumy — pre súpisku aj pre
 * Flexi mu treba otočiť znamienko, lebo oba doklady len sčítavajú.
 */
const znamienko = (typ: unknown, celkom?: unknown): number =>
  text(typ) === "credit_note" && !(Number(celkom) < 0) ? -1 : 1;

const NAZOV_TYPU: Record<string, string> = {
  regular: "Faktúra",
  proforma: "Zálohová faktúra",
  credit_note: "Dobropis",
  debit_note: "Ťarchopis",
  advance_payment: "Doklad k prijatej platbe",
};

const NAZOV_UHRADY: Record<string, string> = {
  bank_transfer: "Prevod",
  cash: "Hotovosť",
  card: "Karta",
  cod: "Dobierka",
  compensation: "Zápočet",
  online: "Platba online",
  paypal: "PayPal",
  advance: "Uhradené zálohou",
};

/** Položka v tuzemskom prenesení — celá faktúra alebo len táto položka. */
const vPreneseni = (invoice: RiadokFaktury, p: PolozkaFaktury) =>
  tuzemskePrenesenie(invoice as any) || Boolean((p as any).prenesenie);

/**
 * Kladné sadzby na doklade — do stĺpcov rekapitulácie (zoradí `zoradSadzby`).
 * Položka v prenesení má vlastný stĺpec „Základ v prenesení“ — keby niesla
 * sadzbu 23 %, započítala by sa inak dvakrát.
 */
function sadzby(invoice: RiadokFaktury, polozky: PolozkaFaktury[]): number[] {
  return [...new Set(polozky.filter((p) => !vPreneseni(invoice, p)).map((p) => cislo(p.vat_rate)))]
    .filter((r) => r > 0);
}

function zaSadzbu(invoice: RiadokFaktury, polozky: PolozkaFaktury[], sadzba: number, zn = 1) {
  const vybrane = polozky.filter((p) => cislo(p.vat_rate) === sadzba && !vPreneseni(invoice, p));
  return {
    zaklad: zn * vybrane.reduce((a, p) => a + cislo(p.subtotal), 0),
    dan: zn * vybrane.reduce((a, p) => a + cislo(p.vat_amount), 0),
  };
}

/**
 * Súpiska faktúr ako tabuľka — jeden riadok na doklad.
 *
 * Toto berie účtovníčka, ktorá má MRP, Premier, Helios alebo len Excel:
 * stĺpce sú pomenované po slovensky a rekapitulácia DPH je rozpísaná po
 * sadzbách, takže doklad sa dá zaúčtovať bez otvárania PDF.
 */
export function buildUniverzalCsv(opts: {
  invoices: { invoice: RiadokFaktury; items: PolozkaFaktury[] }[];
  /** Krajina firmy — podľa nej domáca mena (SK → EUR, CZ → CZK). */
  krajina?: string | null;
}): string {
  const domaca = domacaMena(opts.krajina);
  /* Stĺpce sadzieb podľa toho, čo sa v dávke naozaj vyskytlo — prázdne by len zavadzali. */
  const pouziteSadzby = zoradSadzby([
    ...new Set(opts.invoices.flatMap(({ invoice, items }) => sadzby(invoice, items))),
  ]);

  /* Stĺpce kurzu pribudnú len vtedy, keď je v dávke doklad v cudzej mene.
     Bez nich by si účtovníčka sčítala koruny s eurami do jedného súčtu. */
  const cudziaMena = opts.invoices.some(
    ({ invoice }) => (text(invoice.currency) || domaca) !== domaca,
  );

  const hlavicka = [
    "Číslo dokladu",
    "Typ dokladu",
    "Dátum vystavenia",
    "Dátum dodania",
    "Dátum splatnosti",
    "Odberateľ",
    "IČO",
    "DIČ",
    "IČ DPH",
    "Ulica",
    "Mesto",
    "PSČ",
    "Štát",
    "Mena",
    ...(cudziaMena ? ["Kurz"] : []),
    "Variabilný symbol",
    "Konštantný symbol",
    "Špecifický symbol",
    "Forma úhrady",
    // Sadzby vzostupne ako všade v aplikácii: 0 % pred kladnými.
    "Základ 0 %",
    ...pouziteSadzby.flatMap((r) => [`Základ ${r} %`, `DPH ${r} %`]),
    "Zľava",
    "Základ spolu",
    "DPH spolu",
    "Celkom",
    ...(cudziaMena ? [`Celkom v ${domaca}`] : []),
    "Prenos daňovej povinnosti",
    "Poznámka",
    // Na koniec, aby staré importy podľa poradia stĺpcov nepraskli.
    "Odpočet zálohy",
    "Na úhradu",
    // Prenesenie len pri niektorých položkách a colné kódy (KN) položiek.
    "Základ v prenesení",
    "Colné kódy",
    // Kontrolný výkaz DPH (oddiel z dokladu) a pri cudzej mene základ a daň v domácej mene.
    "KV DPH",
    ...(cudziaMena ? [`Základ v ${domaca}`, `DPH v ${domaca}`] : []),
  ];

  const riadky = opts.invoices.map(({ invoice, items: povodne }) => {
    const zn = znamienko(invoice.type, invoice.total);
    // Stĺpce po sadzbách musia niesť zľavu na doklad, inak nesedia so „Základ spolu".
    const items = riadkySoZlavou(povodne, (invoice as any).discount_total);
    const odpocet = sumaOdpoctov((invoice as any)._odpocty) || cislo((invoice as any).advance_amount);
    const jeOdpocet = text(invoice.type) === "regular" || text(invoice.type) === "debit_note";
    // Položka v prenesení nie je oslobodené plnenie — má vlastný stĺpec.
    const pdp = (p: PolozkaFaktury) => vPreneseni(invoice, p);
    const nulova =
      zn *
      items
        .filter((p) => cislo(p.vat_rate) === 0 && !pdp(p))
        .reduce((a, p) => a + cislo(p.subtotal), 0);
    const zakladPdp = zn * items.filter(pdp).reduce((a, p) => a + cislo(p.subtotal), 0);
    const domacaSuma = (vMene: unknown, vDomacej: unknown) =>
      (text(invoice.currency) || domaca) === domaca ? cislo(vMene) : cislo(vDomacej);
    const colneKody = [
      ...new Set(povodne.map((p) => text((p as any).colny_kod)).filter(Boolean)),
    ].join(", ");
    /* Suma v domácej mene: pri nej tá istá suma, inak prepočet uložený na doklade. */
    const vEur =
      (text(invoice.currency) || domaca) === domaca ? cislo(invoice.total) : cislo(invoice.total_eur);
    const bunky = [
      text(invoice.invoice_number),
      NAZOV_TYPU[text(invoice.type) || "regular"] ?? "Faktúra",
      text(invoice.issue_date),
      text(invoice.delivery_date) || text(invoice.issue_date),
      text(invoice.due_date),
      text(invoice.customer_name),
      text(invoice.customer_ico),
      text(invoice.customer_dic),
      text(invoice.customer_ic_dph),
      text(invoice.customer_street),
      text(invoice.customer_city),
      text(invoice.customer_zip),
      // Kód krajiny ako v ostatných exportoch — „Slovensko“ by import do MRP/Premier nespároval.
      kodStatu(invoice.customer_country) ?? (text(invoice.customer_country) || "SK"),
      text(invoice.currency) || domaca,
      ...(cudziaMena ? [kurzSk(invoice.exchange_rate)] : []),
      vsVystavenej(invoice),
      text(invoice.constant_symbol),
      text(invoice.specific_symbol),
      NAZOV_UHRADY[text(invoice.payment_method)] ?? text(invoice.payment_method),
      dveSk(nulova),
      ...pouziteSadzby.flatMap((r) => {
        const s = zaSadzbu(invoice, items, r, zn);
        return [dveSk(s.zaklad), dveSk(s.dan)];
      }),
      dveSk(zn * cislo(invoice.discount_total)),
      dveSk(zn * cislo(invoice.subtotal)),
      dveSk(zn * cislo(invoice.vat_total)),
      dveSk(zn * cislo(invoice.total)),
      ...(cudziaMena ? [dveSk(zn * vEur)] : []),
      invoice.reverse_charge ? "áno" : items.some(pdp) ? "pri položkách" : "nie",
      text(invoice.notes) || text(invoice.intro_note),
      jeOdpocet && odpocet ? dveSk(odpocet) : "",
      dveSk(zn * cislo(invoice.total) - (jeOdpocet ? odpocet : 0)),
      zakladPdp ? dveSk(zakladPdp) : "",
      colneKody,
      text((invoice as any).kv_clenenie) === "X" ? "nezahŕňať" : text((invoice as any).kv_clenenie),
      ...(cudziaMena
        ? [
            dveSk(zn * domacaSuma(invoice.subtotal, invoice.subtotal_eur)),
            dveSk(zn * domacaSuma(invoice.vat_total, invoice.vat_total_eur)),
          ]
        : []),
    ];
    return bunky.map(csvPole).join(";");
  });

  return [hlavicka.map(csvPole).join(";"), ...riadky].join("\r\n") + "\r\n";
}

const esc = (h: unknown): string =>
  bezZakazanychXml(text(h))
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * ABRA Flexi (winstrom) — dávka vydaných faktúr.
 *
 * Doklady idú ako `faktura-vydana` s položkami typu `typPolozky.obecny`;
 * sadzba sa neposiela číslom, ale priehradkou (`typSzbDph`), lebo Flexi si
 * percentá drží vo vlastnom číselníku podľa obdobia. Odberateľ sa nepáruje
 * na adresár — `nazFirmy` a adresa idú priamo na doklad, aby import
 * nespadol na chýbajúcom kóde firmy.
 *
 * Čo sa nevyváža a prečo:
 *  - **zálohová faktúra** — Flexi ju vedie ako vlastný typ „Záloha", ktorého
 *    kód si firma v číselníku premenúva. Poslať ju ako obyčajnú faktúru by
 *    v účtovníctve vyrobilo pohľadávku, ktorá neexistuje.
 *  - **cudzia mena** — základné polia (`sumZklCelkem`…) sú v domácej mene a
 *    cudzia patrí do `*Men` spolu s `kurz`om. Kým to nevieme naplniť z oboch
 *    strán, radšej doklad vynecháme, než by sme 10 000 Kč poslali ako eurá.
 */
export function buildFlexiXml(opts: {
  invoices: { invoice: RiadokFaktury; items: PolozkaFaktury[] }[];
  /** Krajina firmy — podľa nej domáca mena a zápis kurzu (SK ECB, CZ ČNB). */
  krajina?: string | null;
  /** Členenie DPH pre tuzemské prenesenie (nastavenie firmy) — do `clenDph` položky. */
  clenenieDphPdp?: string | null;
}): { xml: string; preskocene: string[] } {
  const domaca = domacaMena(opts.krajina);
  const preskocene: string[] = [];
  const doklady: string[] = [];

  for (const { invoice, items: povodne } of opts.invoices) {
    const cislo_dokladu = text(invoice.invoice_number) || "?";
    const typ = text(invoice.type) || "regular";
    if (typ === "proforma") {
      preskocene.push(`${cislo_dokladu} — zálohová faktúra, Flexi ju vedie ako vlastný typ Záloha`);
      continue;
    }
    if (typ === "advance_payment") {
      preskocene.push(`${cislo_dokladu} — daňový doklad k prijatej platbe, vo Flexi ho založte k zálohe (účtuje sa len DPH)`);
      continue;
    }
    // Odpočet zdanenej zálohy ide ako záporné položky; nezdanenú treba naviazať ručne.
    const prekazka = prekazkaOdpoctu(invoice as any, "ABRA Flexi");
    if (prekazka) {
      preskocene.push(prekazka);
      continue;
    }
    /*
      Cudzia mena: `sum*` sú v domácej mene, `*Men` v mene faktúry, kurz v
      hlavičke (Flexi: domácej meny za `kurzMnozstvi` jednotiek).
    */
    const mena = text(invoice.currency) || domaca;
    const cudzia = mena !== domaca;
    const zaJednu = domacejZaJednotku((invoice as any).exchange_rate, opts.krajina);
    if (cudzia && !(zaJednu > 0)) {
      preskocene.push(`${cislo_dokladu} — faktúra v mene ${mena} nemá kurz`);
      continue;
    }
    const tm = (x: number) => (cudzia ? Math.round(x * zaJednu * 100) / 100 : x);
    const { kurz: kurzFlexi, mnozstvo: kurzMnozstvi } = kurzZaMnozstvo(
      (invoice as any).exchange_rate,
      opts.krajina,
    );
    const men = (nazov: string, x: number, odsadenie: string) =>
      cudzia ? `\n${odsadenie}<${nazov}Men>${dve(x)}</${nazov}Men>` : "";

    const zn = znamienko(typ, invoice.total);
    /*
      Zľava na doklad je len v hlavičke — položky ju musia niesť, inak sa súčty
      položiek rozídu so súčtami faktúry. Odpočet zálohy ide ako záporné položky
      a o jeho sumy sa znížia aj súčty z hlavičky.
    */
    const odpocty = ((invoice as any)._odpocty ?? []) as OdpocetZalohy[];
    const items = [
      ...riadkySoZlavou(povodne, (invoice as any).discount_total),
      ...(polozkyOdpoctu(odpocty) as unknown as PolozkaFaktury[]),
    ];
    const odp = suhrnOdpoctov(odpocty);
    const odpZaklad = odp.reduce((a, r) => a + r.zaklad, 0);
    const odpDph = odp.reduce((a, r) => a + r.dph, 0);
    /* Priehradka podľa sadzieb krajiny ku dňu plnenia (SK: 23 základná, 19 znížená,
       5 druhá znížená) — nie „najvyššia na doklade je základná“, inak by faktúra
       len s 19 % išla do základnej priehradky a 5 % do tej istej ako 19 %. */
    const hladiny = priehradkySadzieb(
      items.map((p) => cislo(p.vat_rate)),
      opts.krajina,
      text(invoice.delivery_date) || text(invoice.issue_date),
    );
    // Tuzemské prenesenie: položka dostane členenie DPH z nastavenia firmy.
    const pdpCela =
      Boolean((invoice as any).reverse_charge) &&
      !/^(eu|export)/i.test(String((invoice as any).reverse_charge_type ?? ""));
    const kodPdp = String(opts.clenenieDphPdp ?? "").trim();
    const polozky = items
      .map((p) => {
        const sadzba = cislo(p.vat_rate);
        const h = sadzba === 0 ? "nulova" : hladiny.get(sadzba);
        const priehradka =
          h === "zakladna"
            ? "typSzbDph.dphZakl"
            : h === "znizena"
              ? "typSzbDph.dphSniz"
              : h === "znizena2"
                ? "typSzbDph.dphSniz2"
                : "typSzbDph.dphOsv";
        return `      <faktura-vydana-polozka>
        <nazev>${esc(p.name)}</nazev>
        <mnozMj>${dve(zn * cislo(p.quantity))}</mnozMj>
        <cenaMj>${dve(p.unit_price)}</cenaMj>
        <typCenyDphK>typCeny.bezDph</typCenyDphK>
        <typSzbDphK>${priehradka}</typSzbDphK>
        <szbDph>${dve(p.vat_rate)}</szbDph>
        <sumZkl>${dve(zn * tm(cislo(p.subtotal)))}</sumZkl>
        <sumDph>${dve(zn * tm(cislo(p.vat_amount)))}</sumDph>
        <sumCelkem>${dve(zn * (tm(cislo(p.subtotal)) + tm(cislo(p.vat_amount))))}</sumCelkem>${
          kodPdp && (pdpCela || (p as any).prenesenie)
            ? `\n        <clenDph>code:${esc(kodPdp)}</clenDph>`
            : ""
        }${men(
          "sumZkl",
          zn * cislo(p.subtotal),
          "        ",
        )}${men("sumDph", zn * cislo(p.vat_amount), "        ")}${men("sumCelkem", zn * cislo(p.total), "        ")}
      </faktura-vydana-polozka>`;
      })
      .join("\n");

    /* `typDokl` je odkaz do číselníka `typ-faktury-vydane`. Kódy FAKTURA a
       DOBROPIS sú v novej inštalácii predvolené; keď si ich firma premenovala,
       import spadne s jasnou hláškou — to je lepšie, než dobropis ticho
       zaúčtovaný ako faktúra. */
    const kodTypu = typ === "credit_note" ? "DOBROPIS" : "FAKTURA";

    doklady.push(`  <faktura-vydana>
    <kod>${esc(invoice.invoice_number)}</kod>
    <typDokl>code:${kodTypu}</typDokl>
    <datVyst>${esc(invoice.issue_date)}</datVyst>
    <duzpPuv>${esc(text(invoice.delivery_date) || text(invoice.issue_date))}</duzpPuv>
    <datSplat>${esc(invoice.due_date)}</datSplat>
    <varSym>${esc(vsVystavenej(invoice))}</varSym>
    <mena>code:${esc(mena)}</mena>${
      cudzia
        ? `\n    <kurz>${kurzFlexi}</kurz>\n    <kurzMnozstvi>${kurzMnozstvi}</kurzMnozstvi>`
        : ""
    }
    <nazFirmy>${esc(invoice.customer_name)}</nazFirmy>
    <ulice>${esc(invoice.customer_street)}</ulice>
    <mesto>${esc(invoice.customer_city)}</mesto>
    <psc>${esc(invoice.customer_zip)}</psc>
    <ic>${esc(invoice.customer_ico)}</ic>
    <dic>${esc(invoice.customer_ic_dph || invoice.customer_dic)}</dic>
    <popis>${esc(text(invoice.intro_note).slice(0, 255))}</popis>
    <poznam>${esc(text(invoice.notes).slice(0, 255))}</poznam>
    <sumZklCelkem>${dve(zn * tm(cislo(invoice.subtotal) - odpZaklad))}</sumZklCelkem>
    <sumDphCelkem>${dve(zn * tm(cislo(invoice.vat_total) - odpDph))}</sumDphCelkem>
    <sumCelkem>${dve(zn * tm(cislo(invoice.total) - odpZaklad - odpDph))}</sumCelkem>${men(
      "sumZklCelkem",
      zn * (cislo(invoice.subtotal) - odpZaklad),
      "    ",
    )}${men("sumDphCelkem", zn * (cislo(invoice.vat_total) - odpDph), "    ")}${men(
      "sumCelkem",
      zn * (cislo(invoice.total) - odpZaklad - odpDph),
      "    ",
    )}
    <polozkyFaktury>
${polozky}
    </polozkyFaktury>
  </faktura-vydana>`);
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<winstrom version="1.0">
${doklady.join("\n")}
</winstrom>
`;
  return { xml, preskocene };
}
