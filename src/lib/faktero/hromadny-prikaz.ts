/*
  Hromadný príkaz na úhradu — súbor SEPA `pain.001.001.03`, ktorý sa nahrá do
  internetbankingu a zaplatí naraz viac prijatých faktúr.

  Verzia `.03` je zámerne staršia: prijímajú ju všetky slovenské a české banky
  (SLSP, VÚB, Tatra banka, ČSOB, Fio…), kým novšiu `.09` zatiaľ len niektoré.
  Súbor pokryje aj banky, na ktoré Faktero nemá napojenie cez API.

  Symboly sa podľa slovenskej konvencie zapisujú do `EndToEndId` ako
  `/VS…/SS…/KS…` — tak ich banka ukáže príjemcovi vo výpise a jeho párovanie
  (aj to vo Fakteri) podľa nich spozná, čo bolo zaplatené.
*/
import { bezZakazanychXml } from "@/lib/bezpecny-text";
import { upravIban } from "./platobny-ucet";
import type { TextPrijemcu } from "./export-nastavenia";

export type FakturaNaUhradu = {
  id: string;
  invoice_number: string | null;
  supplier_name: string | null;
  supplier_iban: string | null;
  amount_total: number | string | null;
  currency: string | null;
  due_date: string | null;
  status: string | null;
  payment_method?: string | null;
  variable_symbol?: string | null;
  specific_symbol?: string | null;
  constant_symbol?: string | null;
  /** Už uhradené — spárované odchádzajúce platby z banky (čiastočná úhrada). */
  uhradene?: number | null;
  /** Zaplatená prijatá zálohová faktúra, ktorú faktúra vyúčtováva. */
  zaloha?: number | null;
  /** Faktúra vo vyúčtovaní výdavkov — zaplatil ju zamestnanec. */
  vyuctovanie_id?: string | null;
  /** Účtovná poznámka faktúry — do správy pre príjemcu, keď si to firma zvolí. */
  note?: string | null;
  /**
   * Zaradená automaticky (eFaktúra) a ešte ju nikto neotvoril
   * (`purchase_invoices.na_kontrolu_at`). Faktúru do Peppolu pošle hocikto —
   * bez kontroly človekom by cudzí IBAN prešiel rovno do platby.
   */
  na_kontrolu?: boolean | null;
  /** Faktúra nepatrí firme (iný odberateľ) — `purchase_invoices.odberatel_nesedi`. */
  odberatel_nesedi?: unknown;
  /** Schválenie eFaktúry (FAK-689): `caka`/`odmietnuta` sa neplatí. */
  efaktura_schvalenie?: string | null;
};

/** Dôvod vynechania faktúry, ktorá nepatrí firme (rovnaký text ako `DOVOD_CUDZIA`). */
export const DOVOD_CUDZIA_PRIKAZ =
  "faktúra nepatrí tejto firme (odberateľ na doklade je iná firma) — skontrolujte ju a potvrďte, že patrí tejto firme, alebo ju presuňte či zmažte";

export type Platba = {
  id: string;
  cisloFaktury: string;
  prijemca: string;
  iban: string;
  suma: number;
  splatnost: string | null;
  vs: string;
  ss: string;
  ks: string;
  /**
   * Referencia platiteľa (ako v Doklado): symbol, ktorý sa do variabilného
   * nezmestí — dlhší než 10 číslic, s písmenami, alebo štruktúrovaná
   * referencia `RF…` (ISO 11649). Ide do správy pre príjemcu.
   */
  referencia: string;
  /** Koľko sa z faktúry odpočítalo (čiastočná úhrada a záloha); 0 = platí sa celá. */
  odpocitane: number;
  /** Účtovná poznámka faktúry (pre správu pre príjemcu). */
  poznamka?: string;
};

export type Preskocena = { id: string; cisloFaktury: string; dovod: string };

/*
  Variabilný symbol. Bez neho sa vezme číslo faktúry — ale len keď je celé
  z číslic. Z „FA-2026/42" by vyskladané číslice dali symbol, ktorý dodávateľ
  nikdy nevystavil, a platbu by spároval s inou faktúrou alebo s ničím.
*/
function variabilnySymbol(f: FakturaNaUhradu): string {
  // Dlhší či nečíselný symbol by sa orezaním zmenil na iný — ide ako referencia.
  if (referenciaPlatitela(f)) return "";
  const zadany = iba(f.variable_symbol, 10);
  if (zadany) return zadany;
  const cislo = String(f.invoice_number ?? "").replace(/\s/g, "");
  return /^\d{1,10}$/.test(cislo) ? cislo : "";
}

/**
 * Referencia platiteľa: variabilný symbol, ktorý nie je 1–10 číslic.
 * Predtým sa takýto symbol orezal na 10 číslic a platba sa u dodávateľa
 * nespárovala — s cudzím alebo dlhým symbolom je správne poslať ho celý.
 */
export function referenciaPlatitela(f: Pick<FakturaNaUhradu, "variable_symbol">): string {
  const v = String(f.variable_symbol ?? "").replace(/\s/g, "");
  if (!v || /^\d{1,10}$/.test(v)) return "";
  return v.slice(0, 35);
}

/** Štruktúrovaná referencia ISO 11649 (`RF` + kontrolné číslice + až 21 znakov). */
export function jeRfReferencia(v: string): boolean {
  const s = v.toUpperCase();
  if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(s)) return false;
  const preusporiadane = (s.slice(4) + s.slice(0, 4))
    .split("")
    .map((z) => (/[A-Z]/.test(z) ? String(z.charCodeAt(0) - 55) : z))
    .join("");
  let zvysok = 0;
  for (const c of preusporiadane) zvysok = (zvysok * 10 + Number(c)) % 97;
  return zvysok === 1;
}

/** Spôsoby úhrady, pri ktorých sa už nič neposiela — zaplatené na mieste. */
export const ZAPLATENE_NA_MIESTE = new Set(["hotovost", "karta", "dobierka", "zapocet"]);

const iba = (v: string | null | undefined, n: number) =>
  String(v ?? "")
    .replace(/\D/g, "")
    .slice(0, n);

/**
 * Z vybraných faktúr vyberie tie, ktoré sa dajú poslať, a pri ostatných povie
 * prečo nie. Nič sa nevynecháva potichu — človek by inak zaplatil menej, než
 * si myslí.
 */
export function pripravPlatby(faktury: FakturaNaUhradu[]): {
  platby: Platba[];
  preskocene: Preskocena[];
} {
  const platby: Platba[] = [];
  const preskocene: Preskocena[] = [];
  /*
    Tá istá faktúra vo výbere dvakrát (napr. prišla mailom dvakrát): rovnaký
    účet, číslo či symbol a suma. Druhú neplatíme — inak odíde dvojitá úhrada.
  */
  const videne = new Set<string>();
  for (const f of faktury) {
    const cisloFaktury = f.invoice_number || "bez čísla";
    const skip = (dovod: string) => preskocene.push({ id: f.id, cisloFaktury, dovod });
    if (f.status === "paid") {
      skip("už je zaplatená");
      continue;
    }
    if (f.status === "cancelled") {
      skip("je stornovaná");
      continue;
    }
    // Koncept ešte nikto nepotvrdil (suma, IBAN) — platiť sa nesmie.
    if (f.status === "draft") {
      skip("je len koncept — najprv ju dokončite");
      continue;
    }
    if (f.odberatel_nesedi) {
      skip(DOVOD_CUDZIA_PRIKAZ);
      continue;
    }
    if (f.efaktura_schvalenie === "odmietnuta") {
      skip("eFaktúra je odmietnutá dodávateľovi — neplatí sa");
      continue;
    }
    if (f.efaktura_schvalenie === "caka") {
      skip("eFaktúra čaká na schválenie — najprv ju schváľte");
      continue;
    }
    if (f.na_kontrolu) {
      skip(
        "zaradila sa automaticky z eFaktúry — najprv ju otvorte a skontrolujte dodávateľa a IBAN",
      );
      continue;
    }
    if (f.vyuctovanie_id) {
      skip("zaplatil ju zamestnanec (je vo vyúčtovaní výdavkov)");
      continue;
    }
    if (f.payment_method && ZAPLATENE_NA_MIESTE.has(f.payment_method)) {
      skip("bola zaplatená hotovosťou alebo kartou");
      continue;
    }
    const mena = (f.currency || "EUR").toUpperCase();
    if (mena !== "EUR") {
      skip(`je v mene ${mena} — SEPA príkaz platí len v eurách`);
      continue;
    }
    const iban = upravIban(f.supplier_iban ?? "");
    if (!iban) {
      skip(f.supplier_iban ? "IBAN dodávateľa nie je platný" : "chýba IBAN dodávateľa");
      continue;
    }
    /*
      Platí sa len zvyšok: čiastočná úhrada spárovaná z banky a zaplatená
      záloha sa odpočítajú, inak by firma tú istú sumu poslala druhýkrát.
    */
    const celkom = Math.round(Number(f.amount_total ?? 0) * 100) / 100;
    const odpocitane =
      Math.round(
        (Math.max(0, Number(f.uhradene ?? 0)) + Math.max(0, Number(f.zaloha ?? 0))) * 100,
      ) / 100;
    const suma = Math.round((celkom - odpocitane) * 100) / 100;
    if (!(celkom > 0)) {
      skip("suma na úhradu nie je kladná");
      continue;
    }
    if (!(suma > 0)) {
      skip(
        odpocitane
          ? "je už celá uhradená (platby z banky alebo záloha)"
          : "suma na úhradu nie je kladná",
      );
      continue;
    }
    const kluc = [
      iban,
      String(f.variable_symbol ?? "").replace(/\s/g, "") || String(f.invoice_number ?? "").trim(),
      suma.toFixed(2),
    ].join("|");
    if (videne.has(kluc)) {
      skip(
        "rovnaká faktúra (účet, symbol aj suma) je vo výbere dvakrát — pravdepodobne duplicita, platí sa raz",
      );
      continue;
    }
    videne.add(kluc);
    platby.push({
      id: f.id,
      cisloFaktury,
      prijemca: f.supplier_name || "Dodávateľ",
      iban,
      suma,
      splatnost: f.due_date,
      vs: variabilnySymbol(f),
      ss: iba(f.specific_symbol, 10),
      ks: iba(f.constant_symbol, 4),
      referencia: referenciaPlatitela(f),
      odpocitane,
      ...(String(f.note ?? "").trim() ? { poznamka: String(f.note).trim() } : {}),
    });
  }
  return { platby, preskocene };
}

/*
  SEPA pripúšťa len základnú latinku. Diakritiku niektoré banky prijmú, iné
  celý súbor odmietnu — preto sa odstraňuje vždy a zvyšok mimo povolenej sady
  sa nahradí medzerou.
*/
export function sepaText(v: string, max: number): string {
  const t = v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.slice(0, max).trim();
}

/**
 * Správa pre príjemcu: referencia `RF…` štruktúrovane (banka ju odovzdá
 * dodávateľovi na spárovanie), iná referencia platiteľa na začiatok textu.
 */
function spravaPrijemcovi(
  p: Pick<Platba, "cisloFaktury" | "referencia" | "vs" | "poznamka">,
  format: TextPrijemcu = "cislo",
): string {
  const ref = String(p.referencia ?? "");
  if (ref && jeRfReferencia(ref))
    return `<Strd><CdtrRefInf><Tp><CdOrPrtry><Cd>SCOR</Cd></CdOrPrtry></Tp><Ref>${xml(ref.toUpperCase())}</Ref></CdtrRefInf></Strd>`;
  const text = textPrijemcu(p, format);
  return `<Ustrd>${xml(sepaText(ref ? `${ref} ${text}` : text, 140))}</Ustrd>`;
}

/**
 * Text pre príjemcu podľa nastavenia firmy (Bankové účty → Nastavenia banky):
 * „Faktura 123" (predvolené), len číslo faktúry, variabilný symbol alebo
 * účtovná poznámka. Bez poznámky či symbolu ide predvolený text.
 */
export function textPrijemcu(
  p: Pick<Platba, "cisloFaktury" | "vs" | "poznamka">,
  format: TextPrijemcu = "cislo",
): string {
  const predvoleny = `Faktura ${p.cisloFaktury}`;
  if (format === "len_cislo") return p.cisloFaktury || predvoleny;
  if (format === "vs") return p.vs ? `VS ${p.vs}` : predvoleny;
  if (format === "poznamka") return String(p.poznamka ?? "").trim() || predvoleny;
  return predvoleny;
}

const xml = (v: string) =>
  bezZakazanychXml(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** `/VS123/SS/KS0308` — prázdne symboly sa vynechajú; bez žiadneho `NOTPROVIDED`. */
export function endToEndId(p: Pick<Platba, "vs" | "ss" | "ks">): string {
  const casti = [p.vs && `/VS${p.vs}`, p.ss && `/SS${p.ss}`, p.ks && `/KS${p.ks}`].filter(Boolean);
  return casti.length ? casti.join("").slice(0, 35) : "NOTPROVIDED";
}

export type Platitel = { meno: string; iban: string; bic?: string | null };

export type NastaveniePrikazu = {
  platitel: Platitel;
  /** Najskorší dátum úhrady (RRRR-MM-DD). */
  datum: string;
  /** `true` = každá faktúra až v deň splatnosti (nie skôr než `datum`). */
  podlaSplatnosti: boolean;
  /** Správa pre príjemcu (nastavenie firmy); predvolene „Faktura <číslo>". */
  textPrijemcu?: TextPrijemcu;
  /** Na skúšky; inak teraz. */
  vytvorene?: Date;
};

/** Dátum, ktorým banka faktúru odošle. */
export function datumUhrady(p: Platba, n: Pick<NastaveniePrikazu, "datum" | "podlaSplatnosti">) {
  if (!n.podlaSplatnosti || !p.splatnost || p.splatnost <= n.datum) return n.datum;
  return p.splatnost;
}

const suma2 = (n: number) => n.toFixed(2);

export function zostavPain001(platby: Platba[], n: NastaveniePrikazu): string {
  if (!platby.length) throw new Error("Žiadna faktúra sa nedá zaplatiť príkazom.");
  const iban = upravIban(n.platitel.iban);
  if (!iban) throw new Error("IBAN účtu, z ktorého sa platí, nie je platný.");
  const vytvorene = n.vytvorene ?? new Date();
  const msgId = `FAKTERO-${vytvorene.toISOString().replace(/\D/g, "").slice(0, 14)}`;
  const celkom = platby.reduce((s, p) => s + Math.round(p.suma * 100), 0) / 100;
  const meno = sepaText(n.platitel.meno, 70) || "Platitel";
  const bic = (n.platitel.bic ?? "").replace(/\s/g, "").toUpperCase();
  const agentPlatitela = /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic)
    ? `<FinInstnId><BIC>${bic}</BIC></FinInstnId>`
    : `<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>`;

  // Banka berie jeden dátum na blok, tak sa platby zoskupia podľa dňa úhrady.
  const bloky = new Map<string, Platba[]>();
  for (const p of platby) {
    const d = datumUhrady(p, n);
    bloky.set(d, [...(bloky.get(d) ?? []), p]);
  }

  const pmtInf = [...bloky.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([datum, zoznam], i) => {
      const sucet = zoznam.reduce((s, p) => s + Math.round(p.suma * 100), 0) / 100;
      const tx = zoznam
        .map(
          (p) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${xml(endToEndId(p))}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${suma2(p.suma)}</InstdAmt></Amt>
        <Cdtr><Nm>${xml(sepaText(p.prijemca, 70) || "Prijemca")}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${p.iban}</IBAN></Id></CdtrAcct>
        <RmtInf>${spravaPrijemcovi(p, n.textPrijemcu)}</RmtInf>
      </CdtTrfTxInf>`,
        )
        .join("\n");
      return `    <PmtInf>
      <PmtInfId>${msgId}-${i + 1}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>false</BtchBookg>
      <NbOfTxs>${zoznam.length}</NbOfTxs>
      <CtrlSum>${suma2(sucet)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt>${datum}</ReqdExctnDt>
      <Dbtr><Nm>${xml(meno)}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${iban}</IBAN></Id><Ccy>EUR</Ccy></DbtrAcct>
      <DbtrAgt>${agentPlatitela}</DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
${tx}
    </PmtInf>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${msgId}</MsgId>
      <CreDtTm>${vytvorene.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${platby.length}</NbOfTxs>
      <CtrlSum>${suma2(celkom)}</CtrlSum>
      <InitgPty><Nm>${xml(meno)}</Nm></InitgPty>
    </GrpHdr>
${pmtInf}
  </CstmrCdtTrfInitn>
</Document>
`;
}
