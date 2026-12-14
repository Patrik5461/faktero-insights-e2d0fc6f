/**
 * Vyčítanie bločku z fotky.
 *
 * Používa sa až vtedy, keď doklad nemá čitateľný QR kód — je to odhad, nie
 * úradný údaj. Preto tu nič nepadá: keď model vráti nezmysel, funkcia vráti
 * `null` a stránka povie, že sa nepodarilo prečítať nič.
 */
import { odpovedNaJson } from "./json-odpoved";
import { sadzbyKrajiny, type KrajinaDane } from "./vat-rates";
import { opravDatumyVAi, pokynDatumov, kontrolaDatumuZAi } from "./datum-dokladu";
import { dnesBratislava } from "./datum-vystavenia";
import { cisloBlocku, POKYN_CISLA_BLOCKU_TELO } from "./cislo-blocku";

export type OcrBlocek = {
  supplier?: string | null;
  ico?: string | null;
  ic_dph?: string | null;
  /** Štát predajcu (ISO kód) podľa adresy alebo IČ DPH na doklade. */
  supplier_country?: string | null;
  /** Adresa predajcu jedným riadkom. */
  supplier_address?: string | null;
  total?: number | null;
  vat_amount?: number | null;
  vat_rate?: number | null;
  currency?: string | null;
  date?: string | null;
  /** Dátum doslovne z dokladu („11/1/2026“) — podľa neho sa určí poradie dňa a mesiaca. */
  date_text?: string | null;
  /** Odhad AI, ako predajca píše dátumy (MDY/DMY/YMD/text). */
  date_format?: string | null;
  /** Veta na kontrolu, keď dátum v nejednoznačnom tvare nevyšiel s istotou. */
  kontrola_datumu?: string | null;
  document_number?: string | null;
  /** Nadpis dokladu tak, ako je vytlačený („ZÁLOHOVÁ FAKTÚRA“). */
  document_title?: string | null;
  /** `zalohova` = proforma/preddavková faktúra, `ostra` = daňový doklad. */
  document_subtype?: string | null;
  items?: Array<{ name: string; quantity: number; unit_price: number; vat_rate: number }>;
  /** Základ dane spolu (bez DPH). */
  net_amount?: number | null;
  /** Rozpis DPH z tabuľky na bločku — riadok za každú sadzbu. */
  vat_breakdown?: Array<{ rate: number; base: number; vat: number }> | null;
  /** Zaokrúhlenie sumy na úhradu (hotovosť), napr. -0.02. */
  rounding?: number | null;
  /** Spôsob úhrady vytlačený na bločku; `null` = na doklade nie je. */
  payment_method?: "hotovost" | "karta" | "prevod" | string | null;
};

/*
 * Pokyn sa skladá podľa krajiny dokladu. Natvrdo tu boli slovenské sadzby a
 * eurá, takže český bloček s 12 % DPH sa čítal so sadzbou 0 % a v eurách —
 * doklad potom sadol do DPH priznania s nulou a nikto si to nevšimol.
 */
const KDE: Record<KrajinaDane, string> = { SK: "na Slovensku", CZ: "v Česku", DE: "v Nemecku" };
const MENA: Record<KrajinaDane, string> = { SK: "EUR", CZ: "CZK", DE: "EUR" };

function pokyn(krajina: KrajinaDane): string {
  const sadzby = sadzbyKrajiny(krajina);
  const zoznam = sadzby.join(", ");
  const vyber = sadzby.join("|");
  const mena = MENA[krajina];
  return `Si OCR asistent pre pokladničné bločky a faktúry. Z dokladu prečítaj údaje.
Doklad môže mať viac strán — položky pozbieraj zo všetkých a sumy vezmi z tej, kde je celkový súčet.
Sadzby DPH ${KDE[krajina]} sú ${zoznam} percent — inú nevracaj, okrem dokladu od predajcu z inej krajiny.
Doklad od predajcu z inej krajiny (palivo v Maďarsku, hotel v Rakúsku — adresa či IČ DPH s cudzím prefixom)
nesie sadzby a menu svojho štátu: prepíš ich presne z dokladu (napr. 27, 18, 5 v Maďarsku) a do
"supplier_country" daj kód štátu predajcu (HU, AT, CZ, PL…). Pri domácom doklade "supplier_country" je "${krajina}".
Dátum vráť tak, ako je na doklade, vo formáte YYYY-MM-DD.
Keď údaj na doklade nie je, daj null; nič si nevymýšľaj.
Vráť VÝHRADNE JSON bez sprievodného textu:
{"supplier":string|null,"ico":string|null,"ic_dph":string|null,"supplier_country":"SK"|"CZ"|"HU"|"AT"|"PL"|string|null,"supplier_address":string|null,"total":number|null,"net_amount":number|null,"vat_amount":number|null,"vat_rate":${vyber}|number|null,"vat_breakdown":[{"rate":${vyber}|number,"base":number,"vat":number}],"currency":"${mena}"|string,"date":"YYYY-MM-DD"|null,"document_number":string|null,"document_title":string|null,"document_subtype":"zalohova"|"ostra"|null,"rounding":number|null,"payment_method":"hotovost"|"karta"|"prevod"|null,"items":[{"name":string,"quantity":number,"unit_price":number,"vat_rate":${vyber}|number}]}
"total" je suma na úhradu (po zaokrúhlení). Zaokrúhlenie („Zaokrúhlenie", napr. -0.02) daj do "rounding",
nie medzi položky; keď na doklade nie je, null.
"payment_method" je spôsob úhrady vytlačený na doklade: "hotovost" (hotovosť, v hotovosti, cash,
vrátené), "karta" (karta, platobná karta, kartou, Visa, Mastercard, Maestro, bezkontaktne,
Apple/Google Pay) alebo "prevod" (prevodom, na účet, príkazom); keď na doklade nie je, null.
Do "document_title" daj nadpis dokladu tak, ako je vytlačený. "document_subtype" je "zalohova"
pri zálohovej, proforma či preddavkovej faktúre (nie je daňový doklad), inak "ostra"; faktúra,
ktorá len odpočítava zaplatenú zálohu, je "ostra".
"net_amount" je základ dane spolu (bez DPH a bez zaokrúhlenia), "vat_amount" DPH spolu.
"vat_breakdown" prepíš presne z tabuľky rozpisu DPH na doklade (sadzba – základ – DPH), riadok za
každú sadzbu vrátane 0 %; keď tabuľka chýba, zrátaj ho z položiek podľa ich sadzby. "vat_rate" vyplň
len vtedy, keď je na doklade jediná sadzba, inak null. Sadzbu ber vždy z dokladu — nikdy nedopĺňaj
predvolenú a nikdy nedávaj celý základ jednej sadzbe, keď doklad má viac sadzieb.
"unit_price" položky je cena za kus S DPH, tak ako je vytlačená.
Zľava na bločku (pod položkou „Zľava", „Zľava 10 %", „Akcia", „Kupón", „Zľava za vernosť" so zápornou
sumou, alebo zľava na celý nákup v súčte) je samostatná položka so ZÁPORNOU "unit_price" (s DPH),
"quantity" 1 a "vat_rate" zľavnenej položky. Pridaj ju LEN keď je zľava na bločku výslovne vytlačená.
"document_number" je ${POKYN_CISLA_BLOCKU_TELO}
Do JSON pridaj aj "date_text" a "date_format".${pokynDatumov(["date"])}`
}

export async function ocrBlocek(
  imageDataUrl: string,
  krajina: KrajinaDane = "SK",
): Promise<OcrBlocek | null> {
  const PROMPT = pokyn(krajina);
  const jePdf = imageDataUrl.startsWith("data:application/pdf");
  if (!imageDataUrl.startsWith("data:image/") && !jePdf) return null;

  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openaiKey) throw new Error("Čítanie z dokladu nie je nastavené.");
  // PDF (aj viacstranové) číta Gemini priamo; obrázkový vstup OpenAI ho nezoberie.
  if (jePdf && !geminiKey) throw new Error("Čítanie PDF nie je na tomto serveri dostupné.");

  let text = "";
  if (geminiKey) {
    const { splitDataUrl } = await import("./gemini.server");
    const { aiVision } = await import("./ai.server");
    const { base64, mimeType } = splitDataUrl(
      imageDataUrl,
      jePdf ? "application/pdf" : "image/jpeg",
    );
    text = await aiVision(base64, mimeType, PROMPT, { ucel: "blocek" });
  } else {
    const model = process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || "gpt-4o";
    const zacalo = Date.now();
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: "Prečítaj údaje z tohto dokladu." },
              { type: "image_url", image_url: { url: imageDataUrl } },
            ],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) throw new Error(`Čítanie z fotky zlyhalo (${res.status}).`);
    const json: any = await res.json();
    // Meranie využitia AI — zostatok kreditu poskytovateľ nepovie, vlastnú
    // spotrebu si teda rátame sami.
    const { zapisPouzitie } = await import("@/lib/faktero/ai-merac.server");
    zapisPouzitie({
      poskytovatel: "openai",
      model,
      ucel: "blocek",
      vstupneTokeny: json?.usage?.prompt_tokens ?? null,
      vystupneTokeny: json?.usage?.completion_tokens ?? null,
      trvanieMs: Date.now() - zacalo,
      ok: true,
    });
    text = json?.choices?.[0]?.message?.content ?? "";
  }

  const parsed = odpovedNaJson<OcrBlocek>(text);
  if (!parsed) return null;

  // Prázdna odpoveď vyzerá ako úspech, ale nie je — stránka by ukázala samé
  // pomlčky a používateľ by nevedel, či sa niečo pokazilo.
  const maNieco =
    parsed.total != null ||
    (parsed.supplier ?? "").trim() !== "" ||
    (Array.isArray(parsed.items) && parsed.items.length > 0);
  if (!maNieco) return null;
  /*
    Dátum v cudzom formáte (účtenka z USA „11/1/2026“ = 1. 11.) — z doslovného
    textu a krajiny predajcu (`datum-dokladu.ts`), pred bránou sadzieb.
  */
  {
    const d = opravDatumyVAi(parsed as unknown as Record<string, unknown>, {
      prijate: dnesBratislava(),
      polia: [["date", true]],
      kluce: { icDph: "ic_dph", adresa: "supplier_address" },
    });
    if (d.zmeny.length) console.warn("[blocek-ocr] dátum podľa formátu predajcu:", d.zmeny.join("; "));
    parsed.date = (d.ai.date as string | null | undefined) ?? parsed.date;
    parsed.kontrola_datumu = kontrolaDatumuZAi(d.ai);
  }
  /*
    Brána zákonných sadzieb (Patrik 16. 11.) — bloček z fotky nesmie niesť
    sadzbu mimo zákonných pre krajinu predajcu a deň dokladu.
  */
  const { zakonneSadzbyZAi } = await import("./zakonne-sadzby-ai");
  const vb = Array.isArray(parsed.vat_breakdown) ? parsed.vat_breakdown : null;
  const { ai } = zakonneSadzbyZAi(
    {
      ...parsed,
      supplier_ic_dph: parsed.ic_dph ?? null,
      vat_breakdown: vb?.map((r) => ({ rate: r.rate, base: r.base, vat: r.vat })) ?? undefined,
    } as Record<string, unknown>,
    { krajina, den: parsed.date ?? null },
  );
  const out = { ...parsed, ...(ai as Partial<OcrBlocek>) } as OcrBlocek & Record<string, unknown>;
  // Identifikátor z pokladnice (UID „O-…“, OKP, kód pokladnice) nie je číslo dokladu.
  out.document_number = cisloBlocku(out.document_number);
  delete out.supplier_ic_dph;
  if (!vb) delete out.vat_breakdown;
  return out;
}
