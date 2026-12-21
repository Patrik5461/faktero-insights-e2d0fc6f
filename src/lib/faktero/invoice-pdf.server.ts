import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { jeVzhladFaktury, vzhladFaktury } from "./vzhlad-faktury";

export function safePdfFileName(s: string): string {
  return `${String(s || "faktura").replace(/[^A-Za-z0-9._-]+/g, "_")}.pdf`;
}

export function invoicePdfPath(companyId: string, invoiceId: string) {
  return `${companyId}/${invoiceId}.pdf`;
}

/**
 * PDF v inom vzore, než má firma predvolený (výber pri tlači či stiahnutí).
 * Leží vedľa uloženého PDF pod vlastným menom — uložené PDF predvoleného
 * vzoru (a jeho hash v `invoices.pdf_source_hash`) sa ním nikdy neprepíše
 * a nikdy sa nevráti namiesto neho.
 */
export function invoicePdfPathVzoru(companyId: string, invoiceId: string, vzor: string) {
  return `${companyId}/${invoiceId}--vzor-${vzor.replace(/[^a-z_]/g, "")}.pdf`;
}

async function computeHash(invoiceId: string): Promise<string | null> {
  const { data, error } = await (supabaseAdmin as any).rpc("faktero_invoice_pdf_hash", {
    _invoice_id: invoiceId,
  });
  if (error) {
    console.warn("[pdf] hash rpc failed", invoiceId, error.message);
    return null;
  }
  return (data as string | null) ?? null;
}

/** Meno používateľa do pätičky „Vystavil“; nič → `null` (vytlačí sa meno firmy). */
export async function menoAutora(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();
    return String((data as any)?.full_name ?? "").trim() || null;
  } catch {
    return null;
  }
}

/*
  Verzia vzhľadu PDF. Hash z databázy pozerá len na dáta dokladu a firmy —
  keď sa zmení šablóna (nie dáta), uložené PDF by ostalo staré. Zvýšenie
  verzie ich pri ďalšom otvorení raz pregeneruje.
    2 — 2026-11: pätička Vystavil/Telefón/E-mail/Web, zápis v OR v rámiku
        dodávateľa.
    3 — 2026-11-06: súčtový riadok „Spolu“ v rekapitulácii DPH, veta
        o prenesení s celým ustanovením (§ 69 ods. 12 písm. a–j, CZ § 92b–92f).
    4 — 2026-11-06: platobné údaje s QR vľavo vedľa súčtov (jeden blok, QR
        nikdy sám na ďalšej strane), úspornejšie medzery — bežný doklad
        s desiatimi položkami je na jednej strane.
    5 — 2026-11-17: dlhý názov / adresa / e-mail dodávateľa a odberateľa sa
        zalomí do rámika (predtým pretiekol za okraj strany), názov nad 40
        znakov menším písmom, oba rámiky rovnako vysoké.
    6 — 2026-11-22: doklad, ktorému na ďalšiu stranu pretiekol len chvost
        (vety o DPH, poznámka, podpisy dodacieho listu), sa nakreslí hustejšie
        a zmestí sa na jednu stranu (faktúra 262400001).
    7 — 2026-12-09: bez zelenej čiary hore, firma bez loga má vľavo hore
        prázdno (nie názov), tri vzhľady (klasický/moderný/kompaktný).
        Samotný vzhľad je v riadku firmy (`invoice_vzhlad`), takže jeho
        zmena vynúti nové PDF cez hash z databázy.
    8 — 2026-12-09: QR PAY by square vo verzii 1.1.0 (1.2.0 Fio banka
        odmietala ako „nepodporovaný typ“) — všetky uložené PDF raz znova.
    9 — 2026-12-21: hlavička PAY by square s verziou 0 podľa špecifikácie
        (Fio banka 1 aj 2 hlásila ako „nepodporovaný QR“).
*/
export const VERZIA_SABLONY_PDF = 9;

/*
  Dobropis sa od 2026-10 kreslí s kladnými sumami. Obsah faktúry sa nezmenil,
  takže hash z databázy je rovnaký a uložené PDF so mínusmi by sa ukazovalo
  ďalej. Značka v hashi ho pri dobropise raz pregeneruje; ostatné doklady
  ostávajú v pamäti, ako boli.
*/
export function hashSVerziou(
  hash: string | null,
  invoice: { type?: string | null },
  vystavil: string | null = null,
  /*
    Platiaca firma nemá v pätičke „Vystavené cez Faktero“. Predplatné je
    v inej tabuľke, než pozerá hash z databázy — začiatok či koniec platenia
    by inak uložené PDF nezmenil.
  */
  bezZnacky = false,
): string | null {
  if (!hash) return hash;
  const sDobropisom = invoice?.type === "credit_note" ? `${hash}:dobropis-kladne` : hash;
  /*
    Meno vystaviteľa je v profile, nie na doklade ani vo firme — premenovanie
    by hash z databázy nezachytil. Ide do hashu len ako odtlačok.
  */
  const odtlacok = vystavil ? `:${createHash("md5").update(vystavil).digest("hex").slice(0, 8)}` : "";
  return `${sDobropisom}:v${VERZIA_SABLONY_PDF}${odtlacok}${bezZnacky ? ":bez-znacky" : ""}`;
}

async function objectExists(companyId: string, invoiceId: string) {
  const { data } = await supabaseAdmin.storage
    .from("invoice-pdfs")
    .list(companyId, { search: `${invoiceId}.pdf`, limit: 1 });
  return Boolean(data && data.length > 0);
}

/**
 * Returns a storage path to a PDF that matches the invoice's current content.
 * Regenerates (and replaces the cached object) whenever the cache is stale,
 * missing, or `force` is set.
 */
/** Hash uloženého PDF, ktoré je pôvodné PDF z Doklada (neprekresľuje sa). */
const HASH_POVODNEHO_PDF = "doklado-povodne-pdf";

/** Pôvodné PDF vystavenej faktúry z Doklada (príloha z prenosu), inak null. */
async function povodnePdfZDoklada(companyId: string, invoiceId: string, dokladoId: string): Promise<Uint8Array | null> {
  const { data: prilohy } = await supabaseAdmin
    .from("invoice_attachments")
    .select("path, mime")
    .eq("company_id", companyId)
    .eq("invoice_id", invoiceId)
    .like("path", `${companyId}/doklado/${dokladoId}/%`)
    .limit(5);
  const p = (prilohy ?? []).find((x: any) => String(x.mime ?? "").includes("pdf") || /\.pdf$/i.test(String(x.path)));
  if (!p) return null;
  const { data: subor } = await supabaseAdmin.storage.from("invoice-attachments").download(p.path);
  return subor ? new Uint8Array(await subor.arrayBuffer()) : null;
}

export async function ensureInvoicePdf(
  invoiceId: string,
  /*
    vzor: vzhľad len pre toto PDF (Tony 11. 12. 2026). Keď sa líši od
    predvoleného vzhľadu firmy, PDF sa vždy nakreslí nanovo do vlastného
    súboru (`invoicePdfPathVzoru`) — bez pamäte, aby sa nikdy nevrátilo PDF
    iného vzoru. Zhodný s predvoleným ide bežnou cestou s pamäťou.
  */
  opts: { force?: boolean; vzor?: string | null } = {},
): Promise<{ path: string; fileName: string; regenerated: boolean }> {
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .maybeSingle();
  if (error || !invoice) {
    console.error("[pdf] invoice not found", invoiceId, error);
    throw new Error("Faktúra nenájdená");
  }

  const fileName = safePdfFileName((invoice as any).invoice_number ?? "faktura");

  /*
    Faktúra prenesená z Doklada má PDF, ktoré odberateľ naozaj dostal — to sa
    nesmie prekresliť (Jarmila 15. 12. 2026). Pôvodné PDF uložil prenos ako
    prílohu `…/doklado/<doklado_id>/…`; použije sa vždy, aj pri inom vzore.
  */
  if ((invoice as any).doklado_id) {
    const povodne = await povodnePdfZDoklada(invoice.company_id, invoice.id, String((invoice as any).doklado_id));
    if (povodne) {
      const ciel = invoicePdfPath(invoice.company_id, invoice.id);
      if ((invoice as any).pdf_source_hash !== HASH_POVODNEHO_PDF || !(await objectExists(invoice.company_id, invoice.id))) {
        const { error: upErr } = await supabaseAdmin.storage
          .from("invoice-pdfs")
          .upload(ciel, povodne, { contentType: "application/pdf", upsert: true });
        if (upErr) throw new Error(`PDF sa nepodarilo nahrať: ${upErr.message}`);
        await supabaseAdmin
          .from("invoices")
          .update({ pdf_url: ciel, pdf_source_hash: HASH_POVODNEHO_PDF } as any)
          .eq("id", invoice.id);
      }
      return { path: ciel, fileName, regenerated: false };
    }
  }

  let jednorazovyVzor: string | null = null;
  if (opts.vzor && jeVzhladFaktury(opts.vzor)) {
    const { data: f } = await supabaseAdmin
      .from("companies")
      .select("invoice_vzhlad")
      .eq("id", invoice.company_id)
      .maybeSingle();
    if (vzhladFaktury((f as any)?.invoice_vzhlad) !== opts.vzor) jednorazovyVzor = opts.vzor;
  }
  const path = jednorazovyVzor
    ? invoicePdfPathVzoru(invoice.company_id, invoice.id, jednorazovyVzor)
    : invoicePdfPath(invoice.company_id, invoice.id);
  const vystavil = await menoAutora((invoice as any).created_by);
  const { jeFirmaPlatiaca } = await import("./platiaci.server");
  const bezZnackyFaktero = await jeFirmaPlatiaca(invoice.company_id);
  const hash = hashSVerziou(await computeHash(invoice.id), invoice, vystavil, bezZnackyFaktero);
  const cachedHash = (invoice as any).pdf_source_hash as string | null;

  const cacheValid =
    !opts.force &&
    !jednorazovyVzor &&
    Boolean(invoice.pdf_url) &&
    Boolean(hash) &&
    cachedHash === hash &&
    (await objectExists(invoice.company_id, invoice.id));

  // Cesta sa vždy počíta — `pdf_url` z riadka mohol člen firmy prepísať na cudzí súbor.
  if (cacheValid) return { path, fileName, regenerated: false };

  const [{ data: items }, { data: company }] = await Promise.all([
    supabaseAdmin.from("invoice_items").select("*").eq("invoice_id", invoice.id).order("position"),
    supabaseAdmin.from("companies").select("*").eq("id", invoice.company_id).maybeSingle(),
  ]);
  if (!company) {
    console.error("[pdf] company not found", invoice.company_id);
    throw new Error("Firma nenájdená");
  }

  const { stiahniObrazokFirmy } = await import("./firma-obrazky.server");
  const [logo, stamp] = await Promise.all([
    stiahniObrazokFirmy((company as any).logo_url, company.id),
    stiahniObrazokFirmy((company as any).stamp_url, company.id),
  ]);
  const logoBytes = logo?.bytes ?? null;
  const logoMime = logo?.mime ?? null;

  let paymentLinkUrl: string | null = null;
  try {
    const { data: link } = await supabaseAdmin
      .from("invoice_payment_links")
      .select("token, status, expires_at")
      .eq("invoice_id", invoice.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      link &&
      link.status !== "cancelled" &&
      (!link.expires_at || new Date(link.expires_at) > new Date())
    ) {
      const base = (process.env.APP_PUBLIC_URL ?? "https://www.faktero.sk").replace(/\/+$/, "");
      paymentLinkUrl = `${base}/pay/${link.token}`;
    }
  } catch {
    /* ignore */
  }

  /*
    Faktúra v cudzej mene musí niesť daň aj v domácej mene firmy (SK eurá,
    CZ koruny). Keď prepočet chýba (napr.
    doklad z importu alebo z času, keď sa kurz neukladal), dotiahne sa teraz —
    inak by na tlači chýbal údaj, ktorý zákon vyžaduje.
  */
  const { domacaMena, krajinaKurzu, nastavenieKurzuDe } = await import("./kurzy");
  const krajinaKurzuFirmy = krajinaKurzu(company.country);
  const { krajinaDane: krajinaDanePdf } = await import("./vat-rates");
  // Nemecká firma: mesačný kurz BMF alebo denný ECB (§ 16 Abs. 6 UStG).
  const nastavenieDe =
    krajinaDanePdf(company.country) === "DE"
      ? nastavenieKurzuDe((company as any).kurz_de_zdroj)
      : null;
  if (
    invoice.currency &&
    invoice.currency !== domacaMena(company.country) &&
    invoice.vat_total_eur == null
  ) {
    try {
      const { prepocitajDoklad } = await import("./kurzy.server");
      const p = await prepocitajDoklad(
        invoice.currency,
        String(invoice.delivery_date || invoice.issue_date),
        {
          zaklad: Number(invoice.subtotal ?? 0),
          dan: Number(invoice.vat_total ?? 0),
          celkom: Number(invoice.total ?? 0),
        },
        krajinaKurzuFirmy,
        nastavenieDe,
      );
      if (p) {
        Object.assign(invoice, {
          exchange_rate: p.kurz,
          exchange_rate_date: p.den,
          exchange_rate_source: p.zdroj,
          subtotal_eur: p.zaklad,
          vat_total_eur: p.dan,
          total_eur: p.celkom,
        });
        await supabaseAdmin
          .from("invoices")
          .update({
            exchange_rate: p.kurz,
            exchange_rate_date: p.den,
            exchange_rate_source: p.zdroj,
            subtotal_eur: p.zaklad,
            vat_total_eur: p.dan,
            total_eur: p.celkom,
          })
          .eq("id", invoice.id);
      }
    } catch (e) {
      console.warn("[pdf] kurz sa nepodarilo doplniť:", String((e as Error)?.message ?? e));
    }
  }

  /*
    Dobropis musí uviesť číslo faktúry, ktorú opravuje (§ 71 ods. 2) — v
    databáze je len odkaz, číslo sa dočíta tu.
  */
  if ((invoice as any).opravuje_fakturu_id) {
    const { data: povodna } = await supabaseAdmin
      .from("invoices")
      .select("invoice_number")
      .eq("id", (invoice as any).opravuje_fakturu_id)
      .maybeSingle();
    if (povodna?.invoice_number) (invoice as any).opravuje_cislo = povodna.invoice_number;
  }

  // Odpočty záloh (zdanená záloha ide do rozpisu DPH so zápornými riadkami).
  let zalohy: import("./zalohy-odpocty").OdpocetZalohy[] | null = null;
  if (invoice.type === "regular" && Number((invoice as any).advance_amount ?? 0) > 0) {
    try {
      const { nacitajOdpocty } = await import("./zalohy-odpocty.server");
      zalohy =
        (await nacitajOdpocty(supabaseAdmin, invoice.company_id, [invoice.id]))[invoice.id] ?? null;
    } catch (e) {
      console.warn("[pdf] odpočty záloh sa nenačítali:", String((e as Error)?.message ?? e));
    }
  }

  const { generateInvoicePdfBytes } = await import("./pdf-generator.server");
  const bytes = await generateInvoicePdfBytes({
    zalohy,
    vystavil,
    company,
    invoice,
    items: items ?? [],
    logoBytes,
    logoMime,
    stampBytes: stamp?.bytes ?? null,
    stampMime: stamp?.mime ?? null,
    paymentLinkUrl,
    bezZnackyFaktero,
    vzhlad: jednorazovyVzor,
  });

  /*
    Nemecká firma: do PDF sa vloží ZUGFeRD / Factur-X (CII XML, profil
    EN 16931) — PDF je tak zároveň e-faktúrou podľa § 14 UStG. Vloží sa len
    XML bez chýb; keď niečo chýba alebo zlyhá, ostane obyčajné PDF a faktúra
    sa vystaví tak či tak.
  */
  let pdfBajty: Uint8Array = bytes;
  const { krajinaDane } = await import("./vat-rates");
  const { maMatZugferd } = await import("./zugferd.server");
  if (krajinaDane(company.country) === "DE" && maMatZugferd(invoice)) {
    try {
      const { nacitajPodkladyFaktury } = await import("./efaktura-de-podklady.server");
      const { zugferdXml, vlozFacturX } = await import("./zugferd.server");
      const podklady = await nacitajPodkladyFaktury(supabaseAdmin, invoice.company_id, invoice.id, {
        invoice,
        items: items ?? [],
        company,
      });
      const { xml, chyby } = zugferdXml(podklady);
      if (chyby.length) {
        console.warn(
          "[pdf] ZUGFeRD sa nevložil, faktúre chýbajú údaje:",
          invoice.id,
          chyby.map((c) => c.code).join(", "),
        );
      } else {
        pdfBajty = await vlozFacturX(bytes, xml, {
          cislo: String((invoice as any).invoice_number ?? ""),
          firma: String(company.name ?? ""),
        });
      }
    } catch (e) {
      console.warn("[pdf] ZUGFeRD zlyhal:", invoice.id, String((e as Error)?.message ?? e));
    }
  }

  /*
    Starý súbor sa NEMAŽE pred nahratím — `upsert` ho nahradí naraz. Mazanie otváralo
    okno, v ktorom súbor neexistoval: detail faktúry na širokej obrazovke si pýta PDF
    pre bočný náhľad a súčasne používateľ klikne „Stiahnuť PDF“ (force) — jedno volanie
    zmazalo súbor, druhé ho práve podpisovalo a hlásilo „PDF sa nepodarilo podpísať“.
  */
  const { error: upErr } = await supabaseAdmin.storage.from("invoice-pdfs").upload(path, pdfBajty, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (upErr) {
    console.error("[pdf] upload failed", path, upErr);
    throw new Error(`PDF sa nepodarilo nahrať: ${upErr.message}`);
  }

  // Jednorazový vzor sa do faktúry nezapisuje — uložené PDF ostáva PDF predvoleného vzoru.
  if (jednorazovyVzor) return { path, fileName, regenerated: true };

  // Re-read the hash: content may have changed while the PDF was rendering.
  const finalHash = hashSVerziou(await computeHash(invoice.id), invoice, vystavil, bezZnackyFaktero);
  await supabaseAdmin
    .from("invoices")
    .update({ pdf_url: path, pdf_source_hash: finalHash } as any)
    .eq("id", invoice.id);

  return { path, fileName, regenerated: true };
}

export async function signInvoicePdf(path: string, fileName: string) {
  const podpis = () =>
    supabaseAdmin.storage
      .from("invoice-pdfs")
      .createSignedUrl(path, 60 * 60, { download: fileName });
  let { data: signed, error } = await podpis();
  // Súbežné generovanie toho istého PDF ho môže práve nahrávať — raz počkať a skúsiť znova.
  if (error && /not found/i.test(String(error.message ?? ""))) {
    await new Promise((r) => setTimeout(r, 1500));
    ({ data: signed, error } = await podpis());
  }
  if (error || !signed) {
    console.error("[pdf] sign failed", path, error);
    throw new Error("PDF sa nepodarilo podpísať na stiahnutie.");
  }
  return signed.signedUrl;
}
