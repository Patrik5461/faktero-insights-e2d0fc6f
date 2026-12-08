/*
  Mesačný výkaz poistného a príspevkov (MV, schéma MVPP-v2026) a Výkaz
  poistného a príspevkov pri nepravidelnom príjme / po skončení (VPP,
  VPP-v2026). Faktero mzdy nepočíta: vymeriavací základ zadá človek (alebo
  prinesie XML z mzdového programu), poistné sa dopočíta podľa `sadzby.ts`.

  Súhrn v hlavičke = súčet riadkov (SP to kontroluje). Prvky `osp` a `pfp`
  sa uvádzajú, len keď sa niektorého zamestnanca týkajú (poznámky v XSD:
  „CELY ELEMENT NEUVADZAT VOBEC“).
*/
import { FONDY, sadzbyPre, vypocitajRiadok, type Fond, type RozsahFondov, type VypocetRiadka } from "./sadzby";
import { atr, cisteRc, datumSp, el, esc, obdobieMmRrrr, suma } from "./xml";

export type DruhVykazu = "MV" | "VPP";

export type RiadokVykazu = {
  rc: string;
  icpv?: string | null;
  /** Len na obrazovku a do súhrnu — do XML nejde. */
  meno?: string;
  employee_id?: string | null;
  typZec: string;
  /** Počet kalendárnych dní poistenia v mesiaci. */
  pocDni: number;
  /** Vymeriavací základ (spravidla hrubý zúčtovaný príjem). */
  vz: number;
  rozsah: RozsahFondov;
  /** Počet hodín k VZ; 999 = nedá sa určiť. */
  pocetHodin?: number | null;
  /** VPP: obdobie RRRR-MM, na ktoré pripadá pomerná časť príjmu. */
  obdobie?: string | null;
  poSkonceni?: boolean | null;
  vynimkaVz?: boolean | null;
};

export type VykazVstup = {
  druh: DruhVykazu;
  /** MV: obdobie RRRR-MM; VPP: mesiac zúčtovania (obdobieVyplPrijmov a číslo výkazu). */
  obdobie: string;
  /** MV: deň výplaty RRRR-MM-DD. */
  denVyplaty?: string | null;
  typVykazu: "R" | "O";
  /** VPP opravný: číslo riadneho výkazu, ku ktorému je oprava (inak sa zostaví MM99RRRR). */
  cisloVykazu?: string | null;
  zamestnavatel: {
    vs: string;
    ico?: string | null;
    dic?: string | null;
    nazov: string;
    tel?: string | null;
    mail?: string | null;
    iban?: string | null;
  };
  fOsoba: { priezvisko: string; meno: string; tel: string; mail: string };
  zostavil: string;
  datum?: string | null;
  riadky: RiadokVykazu[];
};

export type SuhrnFondu = { zamestnavatel: number; zamestnanec: number };

export type VypocitanyVykaz = {
  riadky: (RiadokVykazu & { vypocet: VypocetRiadka })[];
  poistne: Record<Fond, SuhrnFondu>;
  spolu: number;
  spoluZamestnanec: number;
  spoluZamestnavatel: number;
  maOsp: boolean;
  maPfp: boolean;
  sadzbyOd: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function vypocitajVykaz(v: VykazVstup): VypocitanyVykaz {
  const s = sadzbyPre(v.obdobie);
  const riadky = v.riadky.map((r) => ({
    ...r,
    vypocet: vypocitajRiadok(r.vz, r.rozsah, s),
  }));
  const poistne = {} as Record<Fond, SuhrnFondu>;
  for (const f of FONDY) {
    poistne[f.kluc] = {
      zamestnavatel: r2(riadky.reduce((a, r) => a + r.vypocet.zamestnavatel[f.kluc], 0)),
      zamestnanec: r2(riadky.reduce((a, r) => a + r.vypocet.zamestnanec[f.kluc], 0)),
    };
  }
  const spoluZamestnanec = r2(riadky.reduce((a, r) => a + r.vypocet.spoluZamestnanec, 0));
  const spoluZamestnavatel = r2(riadky.reduce((a, r) => a + r.vypocet.spoluZamestnavatel, 0));
  return {
    riadky,
    poistne,
    spolu: r2(spoluZamestnanec + spoluZamestnavatel),
    spoluZamestnanec,
    spoluZamestnavatel,
    maOsp: riadky.some((r) => r.rozsah.osp),
    maPfp: riadky.some((r) => r.rozsah.pfp),
    sadzbyOd: s.platnostOd,
  };
}

/** Číslo VPP: MM99RRRR (mesiac a rok zúčtovania). */
export function cisloVpp(obdobie: string): string {
  const mm = obdobieMmRrrr(obdobie);
  return `${mm.slice(0, 2)}99${mm.slice(2)}`;
}

function riadokXml(r: VypocitanyVykaz["riadky"][number], pc: number, druh: DruhVykazu): string {
  const p = r.vypocet;
  const a: Record<string, unknown> = {
    pc,
    rc: cisteRc(r.rc),
    icpv: r.icpv || undefined,
    ...(druh === "VPP" ? { obdobie: obdobieMmRrrr(r.obdobie || "") } : {}),
    pocDni: Math.round(r.pocDni),
    typZec: r.typZec,
    vynimkaVZ: r.vynimkaVz ? "1" : "0",
    vzNp: suma(p.vz.np),
    vzSp: suma(p.vz.sp),
    vzIp: suma(p.vz.ip),
    vzPvn: suma(p.vz.pvn),
    vzUp: suma(p.vz.up),
    vzGp: suma(p.vz.gp),
    vzRfs: suma(p.vz.rfs),
    vzZecNp: suma(p.vz.np),
    vzZecSp: suma(p.vz.sp),
    vzZecIp: suma(p.vz.ip),
    vzZecPvn: suma(p.vz.pvn),
    ...(r.rozsah.osp ? { vzZecOsp: suma(p.vz.osp) } : {}),
    npZamtel: suma(p.zamestnavatel.np),
    npZamnec: suma(p.zamestnanec.np),
    spZamtel: suma(p.zamestnavatel.sp),
    spZamnec: suma(p.zamestnanec.sp),
    ipZamtel: suma(p.zamestnavatel.ip),
    ipZamnec: suma(p.zamestnanec.ip),
    pvnZamtel: suma(p.zamestnavatel.pvn),
    pvnZamnec: suma(p.zamestnanec.pvn),
    upZamtel: suma(p.zamestnavatel.up),
    gpZamtel: suma(p.zamestnavatel.gp),
    rfsZamtel: suma(p.zamestnavatel.rfs),
    ...(r.rozsah.osp ? { ospZamnec: suma(p.zamestnanec.osp) } : {}),
    ...(r.rozsah.pfp ? { vzPfp: suma(p.vz.pfp), pfpZamtel: suma(p.zamestnavatel.pfp) } : {}),
    ...(druh === "VPP" && r.poSkonceni ? { poSkonceni: "true" } : {}),
    pocetHodin:
      r.pocetHodin == null || Number.isNaN(Number(r.pocetHodin))
        ? druh === "MV"
          ? "999.00"
          : undefined
        : suma(r.pocetHodin),
  };
  return `      <poistneZamestnanca${atr(a)}/>\n`;
}

/** XML výkazu (MV alebo VPP) v UTF-8. */
export function vykazXml(v: VykazVstup, vypocet: VypocitanyVykaz = vypocitajVykaz(v)): string {
  if (!v.riadky.length) throw new Error("Výkaz musí mať aspoň jedného zamestnanca.");
  const koren = v.druh === "MV" ? "mvpp" : "vpp";
  const ns = v.druh === "MV" ? "http://socpoist.sk/xsd/mvpp2026" : "http://socpoist.sk/xsd/vpp2026";
  const z = v.zamestnavatel;
  const p = vypocet.poistne;
  const ident = z.ico
    ? `<ico>${esc(z.ico.replace(/\s/g, ""))}</ico>`
    : z.dic
      ? `<dic>${esc(z.dic.replace(/\s/g, ""))}</dic>`
      : "";
  const hlavicka =
    v.druh === "MV"
      ? el("obdobie", obdobieMmRrrr(v.obdobie), "  ") + el("denVyplaty", datumSp(v.denVyplaty), "  ")
      : el("cisloVykazu", v.cisloVykazu || cisloVpp(v.obdobie), "  ") +
        el("obdobieVyplPrijmov", obdobieMmRrrr(v.obdobie), "  ");
  const dvojica = (f: Fond, zamnec: boolean) =>
    `    <${f}><${f}Zamtel>${suma(p[f].zamestnavatel)}</${f}Zamtel>${zamnec ? `<${f}Zamnec>${suma(p[f].zamestnanec)}</${f}Zamnec>` : ""}</${f}>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<${koren} xmlns="${ns}">\n` +
    `  <typDoc>${v.druh === "MV" ? "MVP00001" : "VPP00001"}</typDoc>\n` +
    hlavicka +
    el("typVykazu", v.typVykazu, "  ") +
    `  <zamestnavatel>\n    <identifikacia>\n` +
    el("variabilnySymbol", z.vs, "      ") +
    `      <identifikator>${ident}</identifikator>\n` +
    el("nazov", z.nazov.trim().slice(0, 144), "      ") +
    el("tel", z.tel ?? "", "      ") +
    el("mail", z.mail ?? "", "      ") +
    `    </identifikacia>\n` +
    (z.iban ? `    <ucet><iban>${esc(z.iban.replace(/\s/g, "").toUpperCase())}</iban></ucet>\n` : "") +
    `  </zamestnavatel>\n` +
    `  <poistne>\n` +
    dvojica("np", true) +
    dvojica("sp", true) +
    dvojica("ip", true) +
    dvojica("pvn", true) +
    dvojica("up", false) +
    dvojica("gp", false) +
    dvojica("rfs", false) +
    (vypocet.maOsp ? `    <osp><ospZamnec>${suma(p.osp.zamestnanec)}</ospZamnec></osp>\n` : "") +
    (vypocet.maPfp ? `    <pfp><pfpZamtel>${suma(p.pfp.zamestnavatel)}</pfpZamtel></pfp>\n` : "") +
    `    <spoluPoistne>${suma(vypocet.spolu)}</spoluPoistne>\n` +
    `  </poistne>\n` +
    `  <fOsoba>\n` +
    el("priezvisko", v.fOsoba.priezvisko.trim().slice(0, 36), "    ") +
    el("meno", v.fOsoba.meno.trim().slice(0, 24), "    ") +
    el("tel", v.fOsoba.tel, "    ") +
    el("mail", v.fOsoba.mail, "    ") +
    `  </fOsoba>\n` +
    `  <vystavenie>\n` +
    el("zostavil", v.zostavil.trim().slice(0, 30), "    ") +
    el("datum", datumSp(v.datum), "    ") +
    `  </vystavenie>\n` +
    `  <priloha>\n    <poistneZamestnancov>\n` +
    vypocet.riadky.map((r, i) => riadokXml(r, i + 1, v.druh)).join("") +
    `    </poistneZamestnancov>\n  </priloha>\n` +
    `</${koren}>\n`
  );
}

/** Kontroly pred odoslaním (nad rámec XSD). */
export function chybyVykazu(v: VykazVstup): string[] {
  const chyby: string[] = [];
  if (!/^\d{10}$/.test(v.zamestnavatel.vs ?? "")) chyby.push("Variabilný symbol zamestnávateľa musí mať 10 číslic.");
  if (!v.zamestnavatel.ico && !v.zamestnavatel.dic) chyby.push("Chýba IČO alebo DIČ zamestnávateľa.");
  if (!/^\d{4}-\d{2}$/.test(v.obdobie)) chyby.push("Vyberte obdobie.");
  if (v.druh === "MV" && !v.denVyplaty) chyby.push("Vyplňte deň výplaty miezd.");
  const f = v.fOsoba;
  if (!f.priezvisko?.trim() || !f.meno?.trim() || !f.tel?.trim() || !f.mail?.trim())
    chyby.push("Vyplňte kontakt na osobu, ktorá výkaz zostavila (meno, priezvisko, telefón, e-mail).");
  if (!v.riadky.length) chyby.push("Pridajte aspoň jedného zamestnanca.");
  try {
    sadzbyPre(v.obdobie);
  } catch (e) {
    chyby.push((e as Error).message);
  }
  v.riadky.forEach((r, i) => {
    const kto = r.meno || `Riadok ${i + 1}`;
    if (!/^\d{9,10}$/.test(cisteRc(r.rc))) chyby.push(`${kto}: chýba alebo je neplatné rodné číslo.`);
    if (!r.typZec) chyby.push(`${kto}: vyberte typ zamestnanca.`);
    if (!(r.pocDni >= 0 && r.pocDni <= 31)) chyby.push(`${kto}: počet dní musí byť 0 až 31.`);
    if (!(r.vz >= 0)) chyby.push(`${kto}: vymeriavací základ nesmie byť záporný.`);
    if (v.druh === "VPP" && !/^\d{4}-\d{2}$/.test(r.obdobie ?? "")) chyby.push(`${kto}: pri VPP uveďte obdobie, na ktoré príjem pripadá.`);
  });
  return chyby;
}

/** Počet kalendárnych dní poistenia v mesiaci podľa nástupu a skončenia. */
export function dniPoisteniaVMesiaci(obdobie: string, nastup?: string | null, koniec?: string | null): number {
  const [r, m] = obdobie.split("-").map(Number) as [number, number];
  const prvy = `${obdobie}-01`;
  const posledny = new Date(Date.UTC(r, m, 0)).toISOString().slice(0, 10);
  const od = nastup && nastup > prvy ? nastup : prvy;
  const doD = koniec && koniec < posledny ? koniec : posledny;
  if (doD < od) return 0;
  return Math.round((Date.parse(doD) - Date.parse(od)) / 86_400_000) + 1;
}
