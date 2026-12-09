import { bezZakazanychXml } from "@/lib/bezpecny-text";
import { krajinaDane, porovnajSadzby } from "./vat-rates";
import { kodStatu } from "./company-autofill";
import { domacaMena, domacejZaJednotku, kurzZaMnozstvo } from "./kurzy";
import { vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { sUctomFaktury } from "./platobny-ucet";
import { riadkySoZlavou } from "./zlavy";
import { odpoctyZapisatelne, suhrnOdpoctov, type OdpocetZalohy } from "./zalohy-odpocty";
import { jeTestovacia } from "./testovacia-firma";
import { isdocKodPlatby } from "./payment-method";

/**
 * ISDOC — český národný formát elektronickej faktúry.
 *
 * Prečo vôbec: v Česku je e-fakturácia voči štátu (B2G) **povinná od roku
 * 2016** a doklad musí byť v ISDOC-u alebo Peppol BIS 3.0. Plošná B2B
 * povinnosť sa tam čaká až po roku 2030, takže pre českú firmu je toto
 * naliehavejšie než eFaktúra cez Peppol.
 *
 * Faktero ISDOC dovtedy vedelo len **čítať** (`isdoc.ts`, import zo
 * SuperFaktúry). Tento modul je opačný smer a zámerne stojí vedľa neho, nie
 * v ňom: čítanie prijíma všeličo, zápis musí sedieť na schému.
 *
 * Overuje sa proti oficiálnej schéme `isdoc-invoice-6.0.2.xsd` (MV ČR) v
 * `isdoc-export.test.ts` — rovnako, ako sa camt.053 overuje proti svojej.
 */

type Riadok = Record<string, any>;

function esc(s: unknown): string {
  if (s === null || s === undefined) return "";
  return bezZakazanychXml(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const c2 = (n: unknown) => Number(n ?? 0).toFixed(2);

/**
 * Číslo účtu a kód banky z IBAN-u.
 *
 * Schéma ich pri platbe na účet vyžaduje oboje a Faktero ich samostatne
 * neeviduje — má len IBAN. Český aj slovenský IBAN má rovnakú stavbu:
 * `CCkk BBBB PPPPPP AAAAAAAAAA` (4 kód banky, 6 predčíslie, 10 účet), takže
 * sa dajú spoľahlivo odvodiť. Pri inom IBAN-e to neplatí a hádať sa nebude.
 */
export function ucetZIbanu(iban?: string | null): { cislo: string; kodBanky: string } | null {
  const s = String(iban ?? "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (!/^(CZ|SK)\d{22}$/.test(s)) return null;
  const kodBanky = s.slice(4, 8);
  const predcislie = s.slice(8, 14).replace(/^0+/, "");
  const ucet = s.slice(14).replace(/^0+/, "") || "0";
  return { cislo: predcislie ? `${predcislie}-${ucet}` : ucet, kodBanky };
}
const c4 = (n: unknown) => Number(n ?? 0).toFixed(4);

/** Prvok sa vynechá, keď je prázdny — schéma väčšinu z nich nepovoľuje prázdne. */
function tag(meno: string, hodnota: unknown): string {
  const v = hodnota === null || hodnota === undefined ? "" : String(hodnota).trim();
  return v ? `<${meno}>${esc(v)}</${meno}>` : "";
}

/** `1` faktúra, `2` dobropis, `3` vrubopis (ťarchopis), `4` zálohová. */
function typDokladu(typ: unknown): string {
  const t = String(typ ?? "regular");
  if (t === "credit_note") return "2";
  if (t === "debit_note") return "3";
  if (t === "proforma") return "4";
  // Daňový doklad k prijatej platbe (daňový zálohový list).
  if (t === "advance_payment") return "5";
  return "1";
}

/**
 * UUID dokladu.
 *
 * Schéma ho vyžaduje a má identifikovať doklad naprieč systémami, takže sa
 * nesmie pri každom vývoze meniť — inak by to isté číslo faktúry prišlo
 * príjemcovi zakaždým ako iný doklad. Odvádza sa preto z `id` faktúry, ktoré
 * je v databáze už samo UUID.
 */
export function uuidDokladu(invoice: Riadok): string {
  const id = String(invoice?.id ?? "");
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return id.toUpperCase();
  }
  // Doklad bez id (náhľad, test) — z čísla faktúry sa poskladá stabilná náhrada.
  const zdroj = `${invoice?.invoice_number ?? ""}|${invoice?.issue_date ?? ""}`;
  let h = 0x811c9dc5;
  const znaky: number[] = [];
  for (let i = 0; i < 32; i++) {
    for (let j = 0; j < zdroj.length; j++) {
      h ^= zdroj.charCodeAt(j) + i;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    znaky.push(h % 16);
  }
  const hex = znaky.map((x) => x.toString(16)).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`.toUpperCase();
}

function strana(o: Riadok, meno: string): string {
  const ulica = String(o.street ?? "").trim();
  /*
    `PartyIdentification` je povinná a `ID` (IČO) v nej takisto — prázdny prvok
    ju zneplatní, ale prázdny **obsah** schéma pripúšťa. Odberateľ bez IČO je
    bežný (fyzická osoba), tak `ID` ostane prázdne a pridá sa naše číslo
    záznamu ako „uživatelské číslo firmy", nech je doklad k niečomu priradený.

    Vyšlo to najavo až na skutočnej faktúre — v teste mali obe strany IČO.
  */
  const ico = String(o.ico ?? "").trim();
  const identifikacia = ico
    ? `<ID>${esc(ico)}</ID>`
    : `<UserID>${esc(String(o.id ?? o.name ?? "").slice(0, 32))}</UserID><ID></ID>`;
  return `
  <${meno}>
   <Party>
    <PartyIdentification>${identifikacia}</PartyIdentification>
    <PartyName>${tag("Name", o.name)}</PartyName>
    <PostalAddress>
     <StreetName>${esc(ulica)}</StreetName>
     <BuildingNumber>${esc(o.building_number ?? "")}</BuildingNumber>
     <CityName>${esc(o.city ?? "")}</CityName>
     <PostalZone>${esc(o.zip ?? "")}</PostalZone>
     <Country>
      <IdentificationCode>${esc(kodStatu(o.country) ?? "CZ")}</IdentificationCode>
      <Name>${esc(o.country_name ?? "")}</Name>
     </Country>
    </PostalAddress>
    ${
      o.ic_dph || o.dic
        ? `<PartyTaxScheme>${tag("CompanyID", o.ic_dph || o.dic)}<TaxScheme>VAT</TaxScheme></PartyTaxScheme>`
        : ""
    }
    ${
      o.email || o.phone
        ? `<Contact>${tag("Name", o.contact_person)}${tag("Telephone", o.phone)}${tag("ElectronicMail", o.email)}</Contact>`
        : ""
    }
   </Party>
  </${meno}>`;
}

/** Súčty po sadzbách. Rekapitulácia v ISDOC-u je povinná a musí sedieť na riadky. */
function podlaSadzieb(items: Riadok[], dobropis: boolean) {
  const mapa = new Map<number, { zaklad: number; dan: number }>();
  for (const it of items) {
    const sadzba = Number(it.vat_rate ?? 0);
    const znamienko = dobropis ? -1 : 1;
    const zaklad =
      znamienko *
      (Number(it.subtotal ?? Number(it.quantity ?? 0) * Number(it.unit_price ?? 0)) || 0);
    const dan = znamienko * (Number(it.vat_amount ?? (zaklad * sadzba) / 100) || 0);
    const r = mapa.get(sadzba) ?? { zaklad: 0, dan: 0 };
    r.zaklad += zaklad;
    r.dan += Math.abs(dan) * (zaklad < 0 ? -1 : 1);
    mapa.set(sadzba, r);
  }
  return [...mapa.entries()]
    .sort((a, b) => porovnajSadzby(a[0], b[0]))
    .map(([sadzba, v]) => ({ sadzba, ...v }));
}

/**
 * Jedna faktúra ako ISDOC dokument.
 *
 * `company` je vystaviteľ, `customer` odberateľ (keď nie je, berú sa údaje
 * odpísané na faktúre — tie sú záväzné a prežijú aj zmazanie karty).
 */
export function buildIsdoc(opts: {
  invoice: Riadok;
  items: Riadok[];
  company: Riadok;
  customer?: Riadok | null;
}): string {
  const { invoice } = opts;
  /*
    Zľava na doklad je v hlavičke; rekapitulácia ISDOC-u sa ale skladá z
    riadkov, tak sa musí rozpočítať, inak dokument nesedí sám so sebou.
  */
  const items = riadkySoZlavou(opts.items, (invoice as any).discount_total);
  // Účet z faktúry, ak si ho zapamätala — inak účet firmy.
  const company = sUctomFaktury(opts.company, invoice);
  /*
    Doklad bez IČO dodávateľa je v Česku neplatný sám o sebe — podateľňa ho
    odmietne. Lepšie to povedať tu než vydať súbor, ktorý nikde neprejde.
  */
  /*
    Testovacia firma IČO nemá zámerne (aby ju párovanie podľa IČO nikdy
    nevybralo namiesto skutočnej). Jej ISDOC je len na skúšku — dodávateľ
    dostane prázdne `ID` a `UserID` ako odberateľ bez IČO.
  */
  if (!String(company?.ico ?? "").trim() && !jeTestovacia(company as any)) {
    throw new Error(
      "Firma nemá vyplnené IČO. Doplňte ho v nastaveniach firmy — bez neho ISDOC neprejde.",
    );
  }
  /*
   * Schéma žiada aspoň jeden `InvoiceLine`. Faktúra bez položiek je vo Faktere
   * bežná (celý doklad popisuje text nad položkami), ale ISDOC ju neunesie —
   * radšej ju z dávky vynechať a povedať to, než poslať súbor, ktorý sa
   * u účtovníčky nenaimportuje.
   */
  if (!items.length) {
    throw new Error("faktúra nemá položky — ISDOC vyžaduje aspoň jeden riadok");
  }
  const dobropis = String(invoice.type ?? "") === "credit_note";
  const mena = String(invoice.currency ?? company.default_currency ?? "CZK").toUpperCase();
  /*
   * Cudzia mena s kurzom: ISDOC chce sumy bez prípony v **domácej** mene firmy
   * (`LocalCurrencyCode`) a sumy v mene faktúry v prvkoch `…Curr`, k tomu
   * `ForeignCurrencyCode` a kurz (`CurrRate` domácej za `RefCurrRate` jednotiek
   * cudzej). Kurz je v zápise banky krajiny, prevod cez `domacejZaJednotku`.
   * Bez kurzu sa ako domáca hlási mena dokladu s kurzom 1 — dvojica „domáca
   * mena + kurz 1" by z 10 000 € spravila 10 000 Kč.
   */
  const domaca = domacaMena(opts.company?.country);
  const zaJednotku =
    mena !== domaca ? domacejZaJednotku(invoice.exchange_rate, opts.company?.country) : 0;
  const cudzia = zaJednotku > 0;
  const hlavickaKurzu = cudzia
    ? kurzZaMnozstvo(invoice.exchange_rate, opts.company?.country)
    : { kurz: 1, mnozstvo: 1 };
  const naDomacu = (x: number) => (cudzia ? Math.round(x * zaJednotku * 100) / 100 : x);
  /** Suma s variantom v cudzej mene pred ňou (riadky, rekapitulácia, zálohy). */
  // Súčet sa v domácej mene skladá z prepočítaných častí, nech sedí na halier.
  const naDomacuSpolu = (...xs: number[]) =>
    Math.round(xs.reduce((a, x) => a + naDomacu(x), 0) * 100) / 100;
  const sumaCurrPred = (meno: string, x: number, domacou = naDomacu(x)) =>
    (cudzia ? `<${meno}Curr>${c2(x)}</${meno}Curr>` : "") + `<${meno}>${c2(domacou)}</${meno}>`;
  /** Suma s variantom v cudzej mene za ňou (LegalMonetaryTotal). */
  const sumaCurrPo = (meno: string, x: number, domacou = naDomacu(x)) =>
    `<${meno}>${c2(domacou)}</${meno}>` + (cudzia ? `<${meno}Curr>${c2(x)}</${meno}Curr>` : "");

  const odberatel = opts.customer ?? {
    name: invoice.customer_name,
    ico: invoice.customer_ico,
    dic: invoice.customer_dic,
    ic_dph: invoice.customer_ic_dph,
    street: invoice.customer_street,
    city: invoice.customer_city,
    zip: invoice.customer_zip,
    country: invoice.customer_country,
    email: invoice.customer_email,
  };

  const znamienko = dobropis ? -1 : 1;
  const riadky = items
    .map((it, i) => {
      const mnozstvo = znamienko * Number(it.quantity ?? 0);
      const jc = Number(it.unit_price ?? 0);
      const sadzba = Number(it.vat_rate ?? 0);
      const zaklad = Number(it.subtotal ?? Number(it.quantity ?? 0) * jc) * znamienko;
      const dan = Number(it.vat_amount ?? (zaklad * sadzba) / 100);
      // Daň má znamienko základu — dobropis je po otočení kladný celý, ako
      // rekapitulácia; inak by riadok (100 / −23 / 77) nesedel so súčtom.
      const sDanou = zaklad + Math.abs(dan) * (zaklad < 0 ? -1 : 1);
      return `
   <InvoiceLine>
    <ID>${i + 1}</ID>
    <InvoicedQuantity unitCode="${esc(String(it.unit ?? "ks").slice(0, 20))}">${c2(mnozstvo)}</InvoicedQuantity>
    ${sumaCurrPred("LineExtensionAmount", zaklad)}
    ${sumaCurrPred("LineExtensionAmountTaxInclusive", sDanou)}
    <LineExtensionTaxAmount>${c2(naDomacu(sDanou) - naDomacu(zaklad))}</LineExtensionTaxAmount>
    <UnitPrice>${c4(cudzia ? jc * zaJednotku : jc)}</UnitPrice>
    <UnitPriceTaxInclusive>${c4((cudzia ? jc * zaJednotku : jc) * (1 + sadzba / 100))}</UnitPriceTaxInclusive>
    <ClassifiedTaxCategory>
     <Percent>${c2(sadzba)}</Percent>
     <VATCalculationMethod>0</VATCalculationMethod>
    </ClassifiedTaxCategory>
    ${tag("Note", it.description)}
    <Item>${tag("Description", it.name || "Položka")}</Item>
   </InvoiceLine>`;
    })
    .join("");

  const sumare = podlaSadzieb(items, dobropis);
  const danSpolu = sumare.reduce((s, r) => s + r.dan, 0);
  const zakladSpolu = sumare.reduce((s, r) => s + r.zaklad, 0);
  const sDanouSpolu = zakladSpolu + danSpolu;

  /*
    Odpočet zdanenej zálohy: daň zo zálohy sa priznala dokladom k prijatej
    platbe, takže v rekapitulácii je „už uplatnené" a doklad nesie len rozdiel
    (AlreadyClaimed* / Difference*); zálohy sa vypíšu v TaxedDeposits.
  */
  const odpocty: OdpocetZalohy[] =
    !dobropis && odpoctyZapisatelne(invoice._odpocty) ? invoice._odpocty : [];
  const uplatnene = new Map(suhrnOdpoctov(odpocty).map((r) => [r.sadzba, r]));
  // Sadzba zálohy, ktorá na vyúčtovaní nie je, musí mať v rekapitulácii vlastný riadok.
  for (const s0 of uplatnene.keys())
    if (!sumare.some((r) => r.sadzba === s0)) sumare.push({ sadzba: s0, zaklad: 0, dan: 0 });
  // Rekapitulácia vzostupne aj s doplnenou sadzbou zálohy (0 → 5 → 19 → 23).
  sumare.sort((a, b) => porovnajSadzby(a.sadzba, b.sadzba));
  const claimed = (s0: number) => uplatnene.get(s0) ?? { sadzba: s0, zaklad: 0, dph: 0 };
  const uplatZaklad = [...uplatnene.values()].reduce((a, r) => a + r.zaklad, 0);
  const uplatDan = [...uplatnene.values()].reduce((a, r) => a + r.dph, 0);
  const rozdielZaklad = zakladSpolu - uplatZaklad;
  const rozdielDan = danSpolu - uplatDan;
  // Súčty v domácej mene z prepočítanej rekapitulácie (pri domácej mene to isté).
  const dZaklad = naDomacuSpolu(...sumare.map((r) => r.zaklad));
  const dDan = naDomacuSpolu(...sumare.map((r) => r.dan));
  const dUplatZaklad = naDomacuSpolu(...[...uplatnene.values()].map((r) => r.zaklad));
  const dUplatDan = naDomacuSpolu(...[...uplatnene.values()].map((r) => r.dph));
  const dRozdiel = Math.round((dZaklad + dDan - dUplatZaklad - dUplatDan) * 100) / 100;

  const taxSubTotals = sumare
    .map((r) => {
      const u = claimed(r.sadzba);
      return `
   <TaxSubTotal>
    ${sumaCurrPred("TaxableAmount", r.zaklad)}
    ${sumaCurrPred("TaxAmount", r.dan)}
    ${sumaCurrPred("TaxInclusiveAmount", r.zaklad + r.dan, naDomacuSpolu(r.zaklad, r.dan))}
    ${sumaCurrPred("AlreadyClaimedTaxableAmount", u.zaklad)}
    ${sumaCurrPred("AlreadyClaimedTaxAmount", u.dph)}
    ${sumaCurrPred("AlreadyClaimedTaxInclusiveAmount", u.zaklad + u.dph, naDomacuSpolu(u.zaklad, u.dph))}
    ${sumaCurrPred("DifferenceTaxableAmount", r.zaklad - u.zaklad, naDomacuSpolu(r.zaklad, -u.zaklad))}
    ${sumaCurrPred("DifferenceTaxAmount", r.dan - u.dph, naDomacuSpolu(r.dan, -u.dph))}
    ${sumaCurrPred(
      "DifferenceTaxInclusiveAmount",
      r.zaklad + r.dan - u.zaklad - u.dph,
      naDomacuSpolu(r.zaklad, r.dan, -u.zaklad, -u.dph),
    )}
    <TaxCategory>
     <Percent>${c2(r.sadzba)}</Percent>
    </TaxCategory>
   </TaxSubTotal>`;
    })
    .join("");

  const zlozky = odpocty.flatMap((o) =>
    o.riadky.map(
      (r) => `
   <TaxedDeposit>
    <ID>${esc(o.doklad ?? o.zaloha)}</ID>
    <VariableSymbol>${esc(
      String(o.vs ?? o.zaloha)
        .replace(/\D/g, "")
        .slice(0, 10),
    )}</VariableSymbol>
    ${sumaCurrPred("TaxableDepositAmount", r.zaklad)}
    ${sumaCurrPred("TaxInclusiveDepositAmount", r.zaklad + r.dph)}
    <ClassifiedTaxCategory>
     <Percent>${c2(r.sadzba)}</Percent>
     <VATCalculationMethod>0</VATCalculationMethod>
    </ClassifiedTaxCategory>
   </TaxedDeposit>`,
    ),
  );
  const zalohyXml = zlozky.length
    ? `\n  <TaxedDeposits>${zlozky.join("")}\n  </TaxedDeposits>`
    : "";

  const ucet = ucetZIbanu(company.iban);
  /*
    Platobné údaje sú v schéme voliteľné, ale keď už tam sú, musia byť úplné.
    Bez rozpoznaného IBAN-u sa preto celá sekcia vynechá — neúplná by doklad
    zneplatnila a vymyslené číslo účtu je horšie než žiadne.
  */
  const kodPlatby = isdocKodPlatby(invoice.payment_method);
  /*
    Iný spôsob ako prevod (hotovosť, karta, dobierka, zápočet, úhrada zálohou)
    bankové údaje nepotrebuje — `Details` sú voliteľné a pri hotovosti by
    chceli doklad o úhrade, ktorý nemáme. Ide len kód a suma.
  */
  const platba =
    kodPlatby !== 42
      ? `
  <PaymentMeans>
   <Payment>
    <PaidAmount>${c2(rozdielZaklad + rozdielDan)}</PaidAmount>
    <PaymentMeansCode>${kodPlatby}</PaymentMeansCode>
   </Payment>
  </PaymentMeans>`
      : ucet
        ? `
  <PaymentMeans>
   <Payment>
    <PaidAmount>${c2(rozdielZaklad + rozdielDan)}</PaidAmount>
    <PaymentMeansCode>42</PaymentMeansCode>
    <Details>
     <PaymentDueDate>${esc(invoice.due_date ?? invoice.issue_date ?? "")}</PaymentDueDate>
     <ID>${esc(ucet.cislo)}</ID>
     <BankCode>${esc(ucet.kodBanky)}</BankCode>
     <Name>${esc(company.bank_name ?? "")}</Name>
     <IBAN>${esc(String(company.iban).replace(/\s+/g, "").toUpperCase())}</IBAN>
     <BIC>${esc(company.swift ?? "")}</BIC>
     ${tag("VariableSymbol", vsVystavenej(invoice))}
     ${tag("ConstantSymbol", invoice.constant_symbol)}
     ${tag("SpecificSymbol", invoice.specific_symbol)}
    </Details>
   </Payment>
  </PaymentMeans>`
        : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.2">
  <DocumentType>${typDokladu(invoice.type)}</DocumentType>
  ${tag("ID", invoice.invoice_number)}
  <UUID>${uuidDokladu(invoice)}</UUID>
  ${tag("IssueDate", invoice.issue_date)}
  ${tag("TaxPointDate", invoice.delivery_date || invoice.issue_date)}
  <VATApplicable>${danSpolu !== 0 ? "true" : "false"}</VATApplicable>
  <!--
    Odkaz na dokument, ktorým odberateľ súhlasil s elektronickou faktúrou.
    Schéma prvok vyžaduje, Faktero taký súhlas nikde neeviduje — vyplniť ho
    vymysleným odkazom by bolo horšie než nechať ho prázdny.
  -->
  <ElectronicPossibilityAgreementReference>${esc(invoice.electronic_agreement_ref ?? "")}</ElectronicPossibilityAgreementReference>
  ${tag("Note", invoice.notes ?? invoice.note)}
  <LocalCurrencyCode>${esc(cudzia ? domaca : mena)}</LocalCurrencyCode>${
    cudzia ? `\n  <ForeignCurrencyCode>${esc(mena)}</ForeignCurrencyCode>` : ""
  }
  <CurrRate>${hlavickaKurzu.kurz}</CurrRate>
  <RefCurrRate>${hlavickaKurzu.mnozstvo}</RefCurrRate>${strana(company, "AccountingSupplierParty")}${strana(odberatel, "AccountingCustomerParty")}
  <InvoiceLines>${riadky}
  </InvoiceLines>
${zalohyXml}
  <TaxTotal>${taxSubTotals}
   ${sumaCurrPred("TaxAmount", rozdielDan, Math.round((dDan - dUplatDan) * 100) / 100)}
  </TaxTotal>
  <LegalMonetaryTotal>
   ${sumaCurrPo("TaxExclusiveAmount", zakladSpolu, dZaklad)}
   ${sumaCurrPo("TaxInclusiveAmount", sDanouSpolu, Math.round((dZaklad + dDan) * 100) / 100)}
   ${sumaCurrPo("AlreadyClaimedTaxExclusiveAmount", uplatZaklad, dUplatZaklad)}
   ${sumaCurrPo("AlreadyClaimedTaxInclusiveAmount", uplatZaklad + uplatDan, Math.round((dUplatZaklad + dUplatDan) * 100) / 100)}
   ${sumaCurrPo("DifferenceTaxExclusiveAmount", rozdielZaklad, Math.round((dZaklad - dUplatZaklad) * 100) / 100)}
   ${sumaCurrPo("DifferenceTaxInclusiveAmount", rozdielZaklad + rozdielDan, dRozdiel)}
   ${sumaCurrPo("PayableRoundingAmount", 0)}
   ${sumaCurrPo("PaidDepositsAmount", 0)}
   ${sumaCurrPo("PayableAmount", rozdielZaklad + rozdielDan, dRozdiel)}
  </LegalMonetaryTotal>${platba}
</Invoice>`;
}
