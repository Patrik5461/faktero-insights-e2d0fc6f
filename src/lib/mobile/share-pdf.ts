/**
 * Natívne zdieľanie PDF/súboru cez Capacitor Share Sheet.
 * Web fallback: stiahnutie cez <a download> alebo Web Share API ak je dostupné.
 */
import { nazovSuboruPdf } from "./akcie-faktury-appky";

export async function sharePdf(opts: {
  fileName: string;
  base64: string; // bez data: prefixu
  title?: string;
  text?: string;
}): Promise<{ ok: boolean; error?: string }> {
  // Lomka v čísle (2026/001) by z názvu spravila priečinok a zápis by zlyhal.
  const subor = nazovSuboruPdf(opts.fileName.replace(/\.pdf$/i, ""));
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      const { Filesystem, Directory } = await import("@capacitor/filesystem");
      const { Share } = await import("@capacitor/share");
      const { prelozit } = await import("./preklady");
      const { nacitajJazyk } = await import("./jazyk");
      const written = await Filesystem.writeFile({
        path: subor,
        data: opts.base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: opts.title ?? subor,
        text: opts.text,
        url: written.uri,
        dialogTitle: prelozit(nacitajJazyk(), "faktury.zdielatPdfOkno"),
      });
      return { ok: true };
    }
  } catch (e: any) {
    return { ok: false, error: e?.message };
  }

  // Web fallback
  try {
    const bin = atob(opts.base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const blob = new Blob([arr], { type: "application/pdf" });
    if ((navigator as any).canShare && (navigator as any).share) {
      const file = new File([blob], subor, { type: "application/pdf" });
      if ((navigator as any).canShare({ files: [file] })) {
        await (navigator as any).share({ files: [file], title: opts.title, text: opts.text });
        return { ok: true };
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = subor;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message };
  }
}
