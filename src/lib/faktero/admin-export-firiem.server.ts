/*
  Export zoznamu firiem z Admin → Firmy do XML a PDF (Patrik 10. 12. 2026).
  Obsah: názov firmy, IČO, DIČ, krajina — rovnaký výber ako zoznam
  (hľadanie, filter aktívne/pozastavené, bez testovacích firiem).
*/
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { RobotoRegularBase64 } from "./fonts/Roboto-Regular";
import { RobotoBoldBase64 } from "./fonts/Roboto-Bold";

export type FirmaNaExport = {
  name: string | null;
  ico: string | null;
  dic: string | null;
  country: string | null;
};

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Riadiace znaky XML 1.0 nepovoľuje.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

export function firmyDoXml(firmy: FirmaNaExport[], vytvorene: string): string {
  const riadky = firmy
    .map(
      (f) =>
        `  <firma>\n    <nazov>${esc(f.name)}</nazov>\n` +
        (f.ico ? `    <ico>${esc(f.ico)}</ico>\n` : "") +
        (f.dic ? `    <dic>${esc(f.dic)}</dic>\n` : "") +
        (f.country ? `    <krajina>${esc(f.country)}</krajina>\n` : "") +
        `  </firma>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<firmy pocet="${firmy.length}" vytvorene="${esc(vytvorene)}">\n${riadky}${riadky ? "\n" : ""}</firmy>\n`;
}

function b64(b: string): Uint8Array {
  return Uint8Array.from(Buffer.from(b, "base64"));
}

function skratNaSirku(text: string, font: PDFFont, velkost: number, sirka: number): string {
  if (font.widthOfTextAtSize(text, velkost) <= sirka) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, velkost) > sirka) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export async function firmyDoPdf(firmy: FirmaNaExport[], vytvorene: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(b64(RobotoRegularBase64), { subset: true });
  const bold = await doc.embedFont(b64(RobotoBoldBase64), { subset: true });
  doc.setTitle("Zoznam firiem — Faktero");

  const W = 595.28;
  const H = 841.89;
  const M = 40;
  const RIADOK = 16;
  const stlpce = [
    { nazov: "#", x: M, sirka: 28, zarovnaj: "r" as const },
    { nazov: "Názov firmy", x: M + 36, sirka: 300 },
    { nazov: "IČO", x: M + 344, sirka: 70 },
    { nazov: "DIČ", x: M + 420, sirka: 75 },
  ];
  const sivy = rgb(0.45, 0.45, 0.45);
  const ciara = rgb(0.85, 0.85, 0.85);

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  let strana = 1;

  const hlavicka = (prva: boolean) => {
    if (prva) {
      page.drawText("Zoznam firiem", { x: M, y: y - 16, size: 16, font: bold });
      page.drawText(`${firmy.length} firiem · vytvorené ${vytvorene}`, {
        x: M,
        y: y - 32,
        size: 9,
        font,
        color: sivy,
      });
      y -= 52;
    }
    for (const s of stlpce) {
      const w = bold.widthOfTextAtSize(s.nazov, 9);
      page.drawText(s.nazov, { x: s.zarovnaj === "r" ? s.x + s.sirka - w : s.x, y, size: 9, font: bold });
    }
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: rgb(0.2, 0.2, 0.2) });
    y -= RIADOK - 4;
  };
  const pata = () =>
    page.drawText(`Strana ${strana}`, {
      x: W - M - font.widthOfTextAtSize(`Strana ${strana}`, 8),
      y: M / 2,
      size: 8,
      font,
      color: sivy,
    });

  hlavicka(true);
  firmy.forEach((f, i) => {
    if (y < M + RIADOK) {
      pata();
      page = doc.addPage([W, H]);
      strana++;
      y = H - M;
      hlavicka(false);
    }
    const bunky = [String(i + 1), String(f.name ?? "").trim() || "—", f.ico ?? "", f.dic ?? ""];
    bunky.forEach((t, k) => {
      const s = stlpce[k];
      const text = skratNaSirku(t, font, 9.5, s.sirka);
      const w = font.widthOfTextAtSize(text, 9.5);
      page.drawText(text, {
        x: s.zarovnaj === "r" ? s.x + s.sirka - w : s.x,
        y,
        size: 9.5,
        font,
        color: k === 0 ? sivy : rgb(0, 0, 0),
      });
    });
    page.drawLine({ start: { x: M, y: y - 5 }, end: { x: W - M, y: y - 5 }, thickness: 0.4, color: ciara });
    y -= RIADOK;
  });
  pata();
  return doc.save();
}
