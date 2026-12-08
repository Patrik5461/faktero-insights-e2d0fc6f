/*
  Kontrola XML proti oficiálnym XSD Sociálnej poisťovne na serveri.

  Schémy sú v repe v `e2e/schemy/socpoist/` (ZDROJ.txt). Validuje
  libxml2-wasm — v package.json je medzi devDependencies (testy), preto sa
  tu načítava len ak je k dispozícii (server ju má, keďže build beží v repe
  s `npm install`). Keď chýba knižnica alebo schéma, vráti `overene: false`
  s dôvodom — odoslanie to nezastaví, SP dokument skontroluje aj sama a chyby
  vráti v odpovedi (uloží sa k odoslaniu).
*/
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { DruhDokumentu } from "./nahrane-xml";

export type VysledokXsd = { overene: boolean; chyby: string[]; dovod?: string; schema?: string };

const SCHEMY: Partial<Record<string, string>> = {
  rlzec2026: "rlfo/RLZEC-v2026.xsd",
  rlzec2027: "rlfo/RLZEC-v2027.xsd",
  mvpp2026: "mv/MVPP-v2026.xsd",
  vpp2026: "vpp/VPP-v2026.xsd",
  eldpzec: "eldp/ELDP-v2015_1.3.xsd",
};

/** Ktorá schéma patrí k dokumentu podľa namespace (UP, PDGP, OPLN verejnú XSD nemajú). */
export function schemaPreNamespace(namespace: string): string | null {
  const kluc = /socpoist\.sk\/xsd\/([a-z0-9]+)/i.exec(namespace)?.[1]?.toLowerCase() ?? "";
  return SCHEMY[kluc] ?? null;
}

function korenSchem(): string | null {
  for (const k of [process.env.FAKTERO_REPO_DIR, process.cwd()].filter(Boolean) as string[]) {
    const c = path.join(k, "e2e/schemy/socpoist");
    if (existsSync(c)) return c;
  }
  return null;
}

let lib: any = null;
async function libxml(): Promise<any | null> {
  if (lib) return lib;
  try {
    const req = createRequire(path.join(process.cwd(), "package.json"));
    const hlavny = req.resolve("libxml2-wasm");
    const l = await import(/* @vite-ignore */ pathToFileURL(hlavny).href);
    lib = l;
    return l;
  } catch {
    return null;
  }
}

const validatory = new Map<string, any>();

export async function overProtiXsd(xml: string, namespace: string, _druh?: DruhDokumentu | null): Promise<VysledokXsd> {
  const relativna = schemaPreNamespace(namespace);
  if (!relativna) return { overene: false, chyby: [], dovod: "Sociálna poisťovňa pre tento druh dokumentu verejnú XSD schému nezverejňuje." };
  const koren = korenSchem();
  if (!koren) return { overene: false, chyby: [], dovod: "Schémy SP nie sú na serveri dostupné." };
  const l = await libxml();
  if (!l) return { overene: false, chyby: [], dovod: "Kontrola proti XSD nie je na serveri dostupná." };
  const cesta = path.join(koren, relativna);
  try {
    let v = validatory.get(cesta);
    if (!v) {
      const xsd = l.XmlDocument.fromBuffer(readFileSync(cesta), { url: pathToFileURL(cesta).href });
      v = l.XsdValidator.fromDoc(xsd);
      validatory.set(cesta, v);
    }
    const doc = l.XmlDocument.fromBuffer(Buffer.from(xml, "utf8"));
    try {
      v.validate(doc);
      return { overene: true, chyby: [], schema: relativna };
    } catch (e: any) {
      const detail: string[] = Array.isArray(e?.details)
        ? e.details.slice(0, 10).map((d: any) => `${d.line ? `riadok ${d.line}: ` : ""}${String(d.message ?? "").trim()}`)
        : [String(e?.message ?? e)];
      return { overene: true, chyby: detail, schema: relativna };
    } finally {
      doc.dispose();
    }
  } catch (e: any) {
    return { overene: true, chyby: [`XML sa nedá prečítať: ${String(e?.message ?? e).slice(0, 300)}`], schema: relativna };
  }
}
