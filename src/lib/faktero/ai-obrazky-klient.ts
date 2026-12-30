/**
 * Spracovanie obrázka v prehliadači pred odoslaním do Faktero AI:
 * zmenší ho a prevedie na JPEG (aj PNG, WEBP a HEIC, ak ho prehliadač vie otvoriť —
 * Safari áno, Chrome na Windows väčšinou nie) a pripraví miniatúru do histórie.
 */

import { MAX_STRANA_NAHLADU, MAX_STRANA_PRE_MODEL, type ObrazokPreAi } from "./ai-obrazky";

function nacitaj(subor: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(subor);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("neotvorí"));
    };
    img.src = url;
  });
}

function doJpeg(img: HTMLImageElement, maxStrana: number, kvalita: number): string {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const pomer = Math.min(1, maxStrana / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * pomer));
  canvas.height = Math.max(1, Math.round(h * pomer));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("neotvorí");
  // Priehľadné PNG (snímka okna) by v JPEG sčernelo.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", kvalita);
}

export async function pripravObrazok(subor: File): Promise<ObrazokPreAi> {
  let img: HTMLImageElement;
  try {
    img = await nacitaj(subor);
  } catch {
    throw new Error(
      /hei[cf]/i.test(subor.type || subor.name)
        ? "Obrázok HEIC sa v tomto prehliadači nedá otvoriť — uložte ho ako JPG alebo PNG."
        : "Obrázok sa nedá otvoriť.",
    );
  }
  const plny = doJpeg(img, MAX_STRANA_PRE_MODEL, 0.85);
  const nahlad = doJpeg(img, MAX_STRANA_NAHLADU, 0.7);
  return { base64: plny.slice(plny.indexOf(",") + 1), mimeType: "image/jpeg", nahlad };
}

/** Obrázky zo schránky (Ctrl+V) alebo z pretiahnutia. */
export function obrazkyZPrenosu(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const subory = Array.from(dt.files ?? []);
  if (subory.length > 0) return subory;
  // Niektoré prehliadače dajú vložený obrázok len cez `items`.
  return Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.getAsFile())
    .filter((f): f is File => Boolean(f));
}

/**
 * Má schránka text? Excel a Word k textu pridávajú aj bitmapu — vtedy sa vloží
 * len text. HTML sa počíta, len keď v ňom po odstránení značiek ostane text:
 * „Kopírovať obrázok“ v Chrome dáva k obrázku HTML s jedinou značkou `<img>`.
 */
export function schrankaMaText(dt: Pick<DataTransfer, "getData"> | null): boolean {
  if (!dt) return false;
  if (dt.getData("text/plain").trim()) return true;
  return textZHtml(dt.getData("text/html")) !== "";
}

export function textZHtml(html: string): string {
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .trim();
}
