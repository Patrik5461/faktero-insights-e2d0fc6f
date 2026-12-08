import { KROK_CENY, formatujCislo } from "@/lib/faktero/mena";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import {
  BunkaPolozky,
  POLE_POLOZKY,
  PolozkyHlavicka,
  PolozkyKontajner,
  RiadokPolozky,
  VYBER_POLOZKY,
} from "@/components/faktero/PolozkyResponzivne";
import {
  importDeliveryNoteFn,
  type DeliveryNoteItem,
} from "@/lib/faktero/ai-delivery-note.functions";
import { captureReceipt } from "@/lib/mobile/receipt-scanner";
import { mnozne } from "@/lib/faktero/mnozne";
import {
  Camera,
  Upload,
  Loader2,
  Trash2,
  Plus,
  FileText,
  History,
  ScanLine,
  Check,
  AlertCircle,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { potvrd } from "@/lib/potvrdenie";
import { PREDPONA_DUPLICITY } from "@/lib/faktero/prijate-duplicity";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { kurzKuDnuFn } from "@/lib/faktero/kurzy.functions";
import {
  bankaKurzu,
  cenaVDomacej,
  datumKurzu,
  normalizujMenu,
  popisKurzu,
} from "@/lib/faktero/sklad-mena";

export const Route = createFileRoute("/_authenticated/sklad/dodaci-list")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Naskenovať dodací list — Faktero") }],
  }),
  component: DeliveryNoteScanPage,
});

type Row = DeliveryNoteItem & { existing_product_id?: string | null };

/** Meny na výber; mena z dokladu, ktorá tu nie je, sa pridá sama. */
const MENY_DODACIEHO = ["EUR", "CZK", "USD", "GBP", "PLN", "HUF", "CHF"];

/** Dnešok v miestnom čase (RRRR-MM-DD). */
function dnesMiestne(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
type ProductOption = { id: string; name: string; code: string | null };

function DeliveryNoteScanPage() {
  const { t } = useT();
  const nav = useNavigate();
  const importFn = useServerFn(importDeliveryNoteFn);
  const kurzFn = useServerFn(kurzKuDnuFn);
  const menaFirmy = useMenaFirmy();
  /* Krajina kurzu podľa meny firmy: korunová firma = ČNB, eurová = ECB. */
  const krajinaKurzu = menaFirmy.kod === "CZK" ? "CZ" : "SK";

  const [fileMeta, setFileMeta] = useState<{ name: string; mime: string; dataUrl: string } | null>(
    null,
  );
  const [supplier, setSupplier] = useState<string>("");
  const [deliveryNumber, setDeliveryNumber] = useState<string>("");
  /* Mena cien na dodacom liste — prázdna = mena firmy, kým AI nepovie inak. */
  const [currency, setCurrency] = useState<string>("");
  const [deliveryDate, setDeliveryDate] = useState<string>(dnesMiestne());
  const [kurz, setKurz] = useState<{ kurz: number; den: string; zdroj: string } | null>(null);
  const [kurzStav, setKurzStav] = useState<"nic" | "nacitavam" | "ok" | "chyba">("nic");
  const [rows, setRows] = useState<Row[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [storagePath, setStoragePath] = useState<string | null>(null);
  const [scanStep, setScanStep] = useState(0); // 0 uploaded, 1 analyzing, 2 extracting, 3 preview
  const [scanError, setScanError] = useState<string | null>(null);
  /* Okno skenu ostáva po chybe otvorené s „Skúsiť znova“, kým ho človek nezavrie (F-04). */
  const [chybaVOkne, setChybaVOkne] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const lastFileRef = useRef<File | null>(null);
  const dragRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    (async () => {
      const [{ data: whs }, { data: prods }] = await Promise.all([
        supabase
          .from("warehouses")
          .select("id, name")
          .eq("company_id", cid)
          .eq("active", true)
          .order("name"),
        supabase
          .from("products")
          .select("id, name, code")
          .eq("company_id", cid)
          .is("deleted_at", null)
          .order("name")
          .limit(500),
      ]);
      setWarehouses(whs ?? []);
      if (whs?.length) setWarehouseId(whs[0].id);
      setProducts(prods ?? []);
    })();
  }, []);

  /*
    Mena vybraná na doklade alebo človekom. Keď ju AI na doklade nenašla,
    ostáva prázdna a formulár sa opýta — predvolená mena firmy by eurový
    dodák potichu zapísala ako koruny (Patrik, 8. 12. 2026).
  */
  const menaVybrana = normalizujMenu(currency);
  const bezMeny = !menaVybrana;
  const menaDokladu = menaVybrana ?? menaFirmy.kod;
  const cudziaMena = !bezMeny && menaDokladu !== menaFirmy.kod;

  /* Kurz do náhľadu — ten istý, ktorým server prepočíta ceny pri zápise. */
  useEffect(() => {
    if (!cudziaMena || !deliveryDate) {
      setKurz(null);
      setKurzStav("nic");
      return;
    }
    const cid = getActiveCompanyId();
    let zruseny = false;
    setKurzStav("nacitavam");
    kurzFn({ data: { mena: menaDokladu, den: deliveryDate, company_id: cid ?? undefined } })
      .then((k) => {
        if (zruseny) return;
        setKurz(k ? { kurz: Number(k.kurz), den: String(k.den), zdroj: String(k.zdroj) } : null);
        setKurzStav(k ? "ok" : "chyba");
      })
      .catch(() => {
        if (zruseny) return;
        setKurz(null);
        setKurzStav("chyba");
      });
    return () => {
      zruseny = true;
    };
  }, [cudziaMena, menaDokladu, deliveryDate, kurzFn]);

  /** Cena v mene firmy pre náhľad; null, keď kurz ešte nie je. */
  function cenaFirmy(cena: number | null | undefined): number | null {
    if (cena == null) return null;
    if (!cudziaMena) return Number(cena);
    if (!kurz) return null;
    return cenaVDomacej(Number(cena), kurz.kurz, krajinaKurzu);
  }

  // Auto-advance progress steps while parsing (1 → 2 → 3 every ~3.5s).
  useEffect(() => {
    if (!parsing) return;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setScanStep((s) => Math.max(s, 1)), 500));
    timers.push(window.setTimeout(() => setScanStep((s) => Math.max(s, 2)), 12000));
    timers.push(window.setTimeout(() => setScanStep((s) => Math.max(s, 3)), 24000));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [parsing]);

  async function handleFile(file: File) {
    lastFileRef.current = file;
    // Abort any in-flight scan before starting a new one.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    cancelledRef.current = false;
    setScanError(null);
    setScanSuccess(false);
    setScanStep(0);
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(file.type))
      return toast.error(t("Podporujeme JPG, PNG, WebP alebo PDF."));

    const MAX_IMAGE = 5 * 1024 * 1024;
    const MAX_PDF = 10 * 1024 * 1024;
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf";

    if (isPdf && file.size > MAX_PDF) {
      return toast.error(
        t("PDF je príliš veľké ({mb} MB). Max 10 MB.", {
          mb: formatujCislo(file.size / 1024 / 1024, 1),
        }),
      );
    }
    if (isImage && file.size > MAX_IMAGE) {
      return toast.error(
        t("Obrázok je príliš veľký ({mb} MB). Max 5 MB.", {
          mb: formatujCislo(file.size / 1024 / 1024, 1),
        }),
      );
    }

    // Resize images > 2MB
    let processed: Blob = file;
    let processedMime = file.type;
    if (isImage && file.size > 2 * 1024 * 1024) {
      try {
        const resized = await resizeImage(file, 1920, 1080, 0.85);
        processed = resized;
        processedMime = "image/jpeg";
      } catch (e) {
        console.warn("[dodaci-list] resize failed, using original:", e);
      }
    }

    const dataUrl: string = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error(t("Nepodarilo sa načítať súbor")));
      r.readAsDataURL(processed);
    });
    setFileMeta({ name: file.name, mime: processedMime, dataUrl });
    setRows([]);
    setStoragePath(null);

    // Upload to storage first – server needs a path, not base64.
    const cid = getActiveCompanyId();
    if (!cid) {
      toast.error(t("Vyberte firmu."));
      return;
    }
    let uploadedPath: string | null = null;
    try {
      const ext = processedMime === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "bin");
      // RLS on storage.objects requires first folder = company UUID.
      const path = `${cid}/delivery-notes/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("imports")
        .upload(path, processed, { contentType: processedMime, upsert: false });
      if (upErr) {
        console.error("[dodaci-list] storage upload failed:", upErr.message);
        toast.error(t("Nahrávanie zlyhalo: {chyba}", { chyba: upErr.message }));
        return;
      }
      uploadedPath = path;
      setStoragePath(path);
    } catch (e: any) {
      console.error("[dodaci-list] storage upload exception:", e);
      toast.error(t("Nahrávanie zlyhalo: {chyba}", { chyba: e?.message ?? t("neznáma chyba") }));
      return;
    }

    // Async job pattern: POST creates job, then poll GET until done/error.
    setParsing(true);
    const signal = controller.signal;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error(t("Chýba prihlásenie."));

      const postRes = await fetch("/api/v1/sklad/parse-delivery-note", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          company_id: cid,
          storage_path: uploadedPath,
          mime_type: processedMime,
        }),
        signal,
      });
      if (!postRes.ok) {
        const text = await postRes.text();
        throw new Error(
          t("Nepodarilo sa spustiť spracovanie ({kod}): {text}", {
            kod: postRes.status,
            text: text.slice(0, 200),
          }),
        );
      }
      const { job_id } = await postRes.json();
      if (!job_id) throw new Error("Chýba job_id");

      // Poll every 2s, up to 5 minutes.
      const started = Date.now();
      const maxMs = 5 * 60 * 1000;
      let finalItems: DeliveryNoteItem[] = [];
      let finalSupplier: string | null = null;
      let finalDelivery: string | null = null;
      let finalCurrency: string | null = null;
      let finalDate: string | null = null;

      while (true) {
        await new Promise((r) => setTimeout(r, 2000));
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        if (Date.now() - started > maxMs)
          throw new Error(t("Spracovanie trvá príliš dlho (timeout)."));

        const pollRes = await fetch(`/api/v1/sklad/parse-delivery-note/${job_id}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
        });
        if (!pollRes.ok) {
          const text = await pollRes.text();
          throw new Error(
            t("Chyba pri načítaní stavu ({kod}): {text}", {
              kod: pollRes.status,
              text: text.slice(0, 200),
            }),
          );
        }
        const j = await pollRes.json();
        if (j.status === "done") {
          finalItems = (j.items ?? []) as DeliveryNoteItem[];
          finalSupplier = j.supplier ?? null;
          finalDelivery = j.delivery_number ?? null;
          finalCurrency = normalizujMenu(j.currency);
          finalDate = typeof j.delivery_date === "string" ? j.delivery_date : null;
          break;
        }
        if (j.status === "error") {
          throw new Error(j.error_message || t("AI spracovanie zlyhalo."));
        }
      }

      if (cancelledRef.current || signal.aborted) return;

      setSupplier(finalSupplier ?? "");
      setDeliveryNumber(finalDelivery ?? "");
      setCurrency(finalCurrency ?? "");
      setDeliveryDate(finalDate ?? dnesMiestne());
      setRows(
        finalItems.map((i) => ({ ...i, existing_product_id: matchExistingProduct(i, products) })),
      );
      setScanStep(4);
      setScanSuccess(true);
      if (!finalItems.length) toast.warning(t("AI nenašlo žiadne položky, doplňte manuálne."));
      else
        toast.success(
          t(
            mnozne(finalItems.length, [
              "AI prečítalo {n} položku.",
              "AI prečítalo {n} položky.",
              "AI prečítalo {n} položiek.",
            ]),
            { n: finalItems.length },
          ),
        );
      // Brief success flash, then auto-close so preview is visible.
      await new Promise((r) => setTimeout(r, 700));
      if (cancelledRef.current || signal.aborted) return;
      setScanSuccess(false);
      setParsing(false);
    } catch (e: any) {
      if (e?.name === "AbortError" || cancelledRef.current) {
        setParsing(false);
        setScanSuccess(false);
        return;
      }
      console.error("[dodaci-list] parse error:", e);
      setScanError(e?.message ?? t("AI spracovanie zlyhalo."));
      setChybaVOkne(true);
      toast.error(e?.message ?? t("AI spracovanie zlyhalo."));
      setParsing(false);
      setScanSuccess(false);
    }
  }

  function cancelScan() {
    cancelledRef.current = true;
    abortRef.current?.abort();
    setChybaVOkne(false);
    setParsing(false);
    setScanSuccess(false);
    setScanStep(0);
  }

  function retryScan() {
    setChybaVOkne(false);
    if (lastFileRef.current) handleFile(lastFileRef.current);
  }

  function resizeImage(file: File, maxW: number, maxH: number, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxW || height > maxH) {
            const ratio = Math.min(maxW / width, maxH / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return reject(new Error("Canvas kontext nedostupný"));
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error("Konverzia zlyhala"))),
            "image/jpeg",
            quality,
          );
        };
        img.onerror = () => reject(new Error("Nepodarilo sa načítať obrázok"));
        img.src = String(ev.target?.result ?? "");
      };
      reader.onerror = () => reject(new Error("FileReader zlyhal"));
      reader.readAsDataURL(file);
    });
  }

  async function shootPhoto() {
    const cap = await captureReceipt();
    if (!cap) return;
    // Convert data URL back to File
    const blob = await (await fetch(cap.dataUrl)).blob();
    const file = new File([blob], `scan-${Date.now()}.jpg`, { type: cap.mimeType || "image/jpeg" });
    handleFile(file);
  }

  function updateRow(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function removeRow(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }
  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        name: "",
        code: null,
        quantity: 1,
        unit: "ks",
        unit_price: 0,
        total_price: null,
        existing_product_id: null,
      },
    ]);
  }

  /** Nová firma sklad nemá — bez neho sa dodací list nedá naskladniť. */
  async function zalozSkladFirme() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    try {
      const { zalozZakladnySklad } = await import("@/lib/faktero/stock.functions");
      const w: any = await zalozZakladnySklad({ data: { company_id: cid } });
      setWarehouses([{ id: w.id, name: w.name }]);
      setWarehouseId(w.id);
      toast.success(t("Firma má teraz Hlavný sklad."));
    } catch (e: any) {
      toast.error(e?.message ?? t("Sklad sa nepodarilo založiť."));
    }
  }

  async function doImport(ajDuplicitu = false) {
    const cid = getActiveCompanyId();
    if (!cid) return toast.error(t("Vyberte firmu."));
    if (!warehouseId) return toast.error(t("Vyberte sklad."));
    const valid = rows.filter((r) => r.name.trim() && r.quantity > 0);
    if (!valid.length) return toast.error(t("Žiadne platné položky."));
    if (bezMeny)
      return toast.error(t("Na doklade nie je uvedená mena. V akej mene sú ceny?"));
    /* Bez kurzu sa cudzia mena prepočítať nedá — server by zápis aj tak odmietol. */
    if (cudziaMena && kurzStav === "chyba")
      return toast.error(
        t("Kurz {mena} k {datum} nie je k dispozícii. Skontrolujte dátum a menu dodacieho listu.", {
          mena: menaDokladu,
          datum: datumKurzu(deliveryDate),
        }),
      );
    setImporting(true);
    try {
      const res = await importFn({
        data: {
          company_id: cid,
          warehouse_id: warehouseId,
          storage_path: storagePath,
          source_filename: fileMeta?.name ?? null,
          supplier: supplier || null,
          delivery_number: deliveryNumber || null,
          currency: menaVybrana,
          delivery_date: deliveryDate || null,
          ajDuplicitu,
          items: valid.map((r) => ({
            name: r.name.trim(),
            code: r.code?.trim() || null,
            quantity: Number(r.quantity),
            unit: r.unit || "ks",
            unit_price: r.unit_price != null ? Number(r.unit_price) : null,
            existing_product_id: r.existing_product_id || null,
          })),
        },
      });
      toast.success(
        t("Naskladnené: {pohyby}, {produkty}.", {
          pohyby: t(mnozne(res.movements, ["{n} pohyb", "{n} pohyby", "{n} pohybov"]), {
            n: res.movements,
          }),
          produkty: t(
            mnozne(res.createdProducts, [
              "{n} nový produkt",
              "{n} nové produkty",
              "{n} nových produktov",
            ]),
            { n: res.createdProducts },
          ),
        }),
      );
      /* Riadok, ktorý sa nenaskladnil, sa musí povedať nahlas — inak by sklad
         ticho nesedel s dodacím listom. */
      if (res.errors > 0) {
        toast.error(
          t("Nenaskladnené riadky: {riadky}", {
            riadky: res.errorList.map((e) => `${e.row} (${e.reason})`).join(", "),
          }),
          { duration: 15000 },
        );
      }
      /* Cena z dodacieho listu je nákupná; predajnú musí človek doplniť sám,
         inak by faktúra produkt predvyplnila nulou. */
      if (res.bezPredajnejCeny?.length) {
        toast.warning(
          t("Doplňte predajnú cenu nových produktov: {zoznam}.", {
            zoznam: res.bezPredajnejCeny.join(", "),
          }),
          { duration: 15000 },
        );
      }
      nav({ to: res.bezPredajnejCeny?.length ? "/produkty" : "/sklad/pohyby" });
    } catch (e: any) {
      const sprava = String(e?.message ?? "");
      if (sprava.startsWith(PREDPONA_DUPLICITY)) {
        setImporting(false);
        const ano = await potvrd(sprava.slice(PREDPONA_DUPLICITY.length), {
          potvrdit: t("Naskladniť aj tak"),
          zrusit: t("Nenaskladňovať"),
          nebezpecne: true,
        });
        if (ano) return doImport(true);
        return;
      }
      toast.error(sprava || t("Import zlyhal."));
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t("Naskenovať dodací list")}
        description={t("AI automaticky extrahuje položky z fotografie alebo PDF.")}
        action={
          <Link
            to="/sklad/dodacie-listy"
            className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-muted"
          >
            <History className="h-4 w-4" /> {t("História")}
          </Link>
        }
      />
      <PageBody>
        <AiScanOverlay
          open={parsing || scanSuccess || chybaVOkne}
          step={scanStep}
          success={scanSuccess}
          error={chybaVOkne ? scanError : null}
          onClose={cancelScan}
          onRetry={retryScan}
        />

        {!fileMeta && (
          <div
            ref={dragRef}
            onDragOver={(e) => {
              e.preventDefault();
              dragRef.current?.classList.add("border-primary");
            }}
            onDragLeave={() => dragRef.current?.classList.remove("border-primary")}
            onDrop={(e) => {
              e.preventDefault();
              dragRef.current?.classList.remove("border-primary");
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className="mx-auto flex max-w-2xl flex-col items-center gap-4 rounded-xl border-2 border-dashed border-input bg-card px-4 py-10 text-center transition-colors sm:px-8"
          >
            <div className="grid h-14 w-14 place-items-center rounded-xl border border-border bg-card text-primary shadow-sm">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <div className="text-base font-semibold">
                {t("Nahrajte alebo odfoťte dodací list")}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {t("JPG, PNG, WebP (max 5 MB) alebo PDF (max 10 MB)")}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={shootPhoto}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <Camera className="h-4 w-4" /> {t("Odfotiť")}
              </button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-muted">
                <Upload className="h-4 w-4" /> {t("Vybrať súbor")}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("Môžete tiež pretiahnuť súbor sem.")}
            </p>
          </div>
        )}

        {fileMeta && (
          <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-border bg-card p-2">
                {fileMeta.mime.startsWith("image/") ? (
                  <img
                    src={fileMeta.dataUrl}
                    alt={t("náhľad")}
                    className="max-h-64 w-full object-contain"
                  />
                ) : (
                  <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                    <FileText className="h-8 w-8" />
                    <span className="max-w-full break-all px-2">{fileMeta.name}</span>
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  setFileMeta(null);
                  setRows([]);
                  setStoragePath(null);
                  setCurrency("");
                  setDeliveryDate(dnesMiestne());
                }}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-xs font-semibold hover:bg-muted"
              >
                {t("Nahrať iný súbor")}
              </button>
            </div>

            <div className="min-w-0 space-y-4">
              {scanError && !parsing && (
                <div
                  role="alert"
                  className="flex flex-wrap items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 flex-none text-destructive" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-destructive">{t("Skenovanie zlyhalo")}</div>
                    <div className="mt-0.5 break-words text-foreground/80">{scanError}</div>
                  </div>
                  <button
                    onClick={() => {
                      if (lastFileRef.current) handleFile(lastFileRef.current);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:opacity-90"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> {t("Skúsiť znova")}
                  </button>
                </div>
              )}

              <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-3 sm:p-5">
                <label className="block">
                  <span className="text-xs font-semibold text-muted-foreground">{t("Sklad")}</span>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  {warehouses.length === 0 && (
                    <span className="mt-2 block rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
                      {t("Firma zatiaľ nemá sklad, tovar by nemal kam prísť.")}
                      <button
                        type="button"
                        onClick={zalozSkladFirme}
                        className="ml-1 font-semibold underline"
                      >
                        {t("Založiť Hlavný sklad")}
                      </button>
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Dodávateľ")}
                  </span>
                  <input
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="—"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Číslo DL")}
                  </span>
                  <input
                    value={deliveryNumber}
                    onChange={(e) => setDeliveryNumber(e.target.value)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="—"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Dátum DL")}
                  </span>
                  <input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Mena cien na DL")}
                  </span>
                  <select
                    value={menaVybrana ?? ""}
                    onChange={(e) => setCurrency(e.target.value)}
                    aria-invalid={bezMeny || undefined}
                    className={`mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm ${
                      bezMeny ? "border-destructive ring-1 ring-destructive" : "border-input"
                    }`}
                  >
                    {bezMeny && (
                      <option value="" disabled>
                        {t("— vyberte menu —")}
                      </option>
                    )}
                    {Array.from(new Set([menaFirmy.kod, ...MENY_DODACIEHO, menaDokladu])).map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                          {m === menaFirmy.kod ? ` — ${t("mena firmy")}` : ""}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                {bezMeny && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-3"
                  >
                    <p className="font-semibold">
                      {t("Na doklade nie je uvedená mena. V akej mene sú ceny?")}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {Array.from(new Set([menaFirmy.kod, ...MENY_DODACIEHO])).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCurrency(m)}
                          className="rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                        >
                          {m}
                          {m === menaFirmy.kod ? ` — ${t("mena firmy")}` : ""}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs">
                      {t("Kým menu nevyberiete, dodací list sa nedá importovať.")}
                    </p>
                  </div>
                )}
                {cudziaMena && (
                  <div
                    role="status"
                    className={`rounded-md border p-2 text-xs sm:col-span-3 ${
                      kurzStav === "chyba"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-warning/30 bg-warning/10 text-foreground"
                    }`}
                  >
                    {kurzStav === "ok" && kurz
                      ? t(
                          "Ceny sú v {mena}, na sklad sa prepočítajú na {domaca} — kurz {banka} k {datum}: {kurz}.",
                          {
                            mena: menaDokladu,
                            domaca: menaFirmy.kod,
                            banka: bankaKurzu(krajinaKurzu),
                            datum: datumKurzu(kurz.den),
                            kurz: popisKurzu(menaDokladu, kurz.kurz, krajinaKurzu),
                          },
                        )
                      : kurzStav === "chyba"
                        ? t(
                            "Kurz {mena} k {datum} nie je k dispozícii. Skontrolujte dátum a menu dodacieho listu.",
                            { mena: menaDokladu, datum: datumKurzu(deliveryDate) },
                          )
                        : t("Načítavam kurz…")}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
                  <div className="text-base font-semibold">
                    {t("Položky ({n})", { n: rows.length })}
                  </div>
                  <button
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    <Plus className="h-3.5 w-3.5" /> {t("Pridať riadok")}
                  </button>
                </div>
                {rows.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                    {parsing
                      ? t("Čakám na AI…")
                      : t("Žiadne položky. Pridajte manuálne alebo nahrajte iný súbor.")}
                  </div>
                ) : (
                  /* Položky podľa šírky kontajnera (PolozkyResponzivne): úzko karta, široko riadok — bez vodorovného posúvania. */
                  <PolozkyKontajner
                    stlpce={
                      cudziaMena
                        ? "minmax(0,1fr) minmax(5rem,7rem) minmax(5rem,7rem) minmax(3.5rem,4.5rem) minmax(5.5rem,7rem) minmax(6rem,8rem) 2.25rem"
                        : "minmax(0,1fr) minmax(5rem,7rem) minmax(5rem,7rem) minmax(3.5rem,4.5rem) minmax(5.5rem,7rem) 2.25rem"
                    }
                    className="px-4 pb-2 pt-2 text-sm sm:px-5"
                  >
                    <PolozkyHlavicka
                      stlpce={[
                        { text: t("Názov / produkt v sklade") },
                        { text: t("Kód") },
                        { text: t("Množstvo"), vpravo: true },
                        { text: t("MJ") },
                        {
                          text: cudziaMena
                            ? t("Cena/ks v {mena}", { mena: menaDokladu })
                            : t("Cena/ks"),
                          vpravo: true,
                        },
                        ...(cudziaMena
                          ? [{ text: t("Cena v {mena}", { mena: menaFirmy.kod }), vpravo: true }]
                          : []),
                        { text: t("Akcie"), skryty: true },
                      ]}
                    />
                    {rows.map((r, i) => (
                      <RiadokPolozky key={i} className="items-start">
                        <BunkaPolozky popis={t("Názov / produkt v sklade")} poradie={1}>
                          <input
                            value={r.name}
                            onChange={(e) => updateRow(i, { name: e.target.value })}
                            aria-label={t("Názov / produkt v sklade")}
                            className={POLE_POLOZKY}
                          />
                          <select
                            value={r.existing_product_id ?? ""}
                            onChange={(e) =>
                              updateRow(i, { existing_product_id: e.target.value || null })
                            }
                            className={`${VYBER_POLOZKY} mt-1 text-xs text-muted-foreground`}
                          >
                            <option value="">{t("— vytvoriť nový / auto-priradiť —")}</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.code ? ` (${p.code})` : ""}
                              </option>
                            ))}
                          </select>
                        </BunkaPolozky>
                        <BunkaPolozky popis={t("Kód")} uzky={10} poradie={5} ako="label">
                          <input
                            value={r.code ?? ""}
                            onChange={(e) => updateRow(i, { code: e.target.value || null })}
                            className={POLE_POLOZKY}
                          />
                        </BunkaPolozky>
                        <BunkaPolozky popis={t("Množstvo")} uzky={4} poradie={2} ako="label">
                          <input
                            type="number"
                            step="0.001"
                            value={r.quantity}
                            onChange={(e) => updateRow(i, { quantity: Number(e.target.value) })}
                            className={`${POLE_POLOZKY} text-right tabular-nums`}
                          />
                        </BunkaPolozky>
                        <BunkaPolozky popis={t("MJ")} uzky={3} poradie={3} ako="label">
                          <input
                            value={r.unit}
                            onChange={(e) => updateRow(i, { unit: e.target.value })}
                            className={POLE_POLOZKY}
                          />
                        </BunkaPolozky>
                        <BunkaPolozky popis={t("Cena/ks")} uzky={5} poradie={4} ako="label">
                          <input
                            type="number"
                            step={KROK_CENY}
                            value={r.unit_price ?? 0}
                            onChange={(e) => updateRow(i, { unit_price: Number(e.target.value) })}
                            className={`${POLE_POLOZKY} text-right tabular-nums`}
                          />
                        </BunkaPolozky>
                        {cudziaMena && (
                          <BunkaPolozky
                            popis={t("Cena v {mena}", { mena: menaFirmy.kod })}
                            uzky={5}
                            poradie={5}
                          >
                            <span
                              className="block py-2 text-right text-sm tabular-nums text-muted-foreground"
                              title={
                                kurz
                                  ? t("Kurz {banka} k {datum}: {kurz}", {
                                      banka: bankaKurzu(krajinaKurzu),
                                      datum: datumKurzu(kurz.den),
                                      kurz: popisKurzu(menaDokladu, kurz.kurz, krajinaKurzu),
                                    })
                                  : undefined
                              }
                            >
                              {cenaFirmy(r.unit_price) != null
                                ? formatujJednotkovuCenu(cenaFirmy(r.unit_price), menaFirmy.kod)
                                : "—"}
                            </span>
                          </BunkaPolozky>
                        )}
                        <BunkaPolozky
                          uzky={2}
                          poradie={6}
                          className="items-end self-end @min-[560px]:self-start"
                        >
                          <button
                            onClick={() => removeRow(i)}
                            aria-label={t("Odstrániť riadok")}
                            title={t("Odstrániť riadok")}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </BunkaPolozky>
                      </RiadokPolozky>
                    ))}
                  </PolozkyKontajner>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  disabled={
                    importing ||
                    rows.length === 0 ||
                    parsing ||
                    bezMeny ||
                    (cudziaMena && kurzStav !== "ok")
                  }
                  onClick={() => doImport()}
                  className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                >
                  {importing
                    ? t("Importujem…")
                    : t("Importovať do skladu ({n})", { n: rows.length })}
                </button>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}

function AiScanOverlay({
  open,
  step,
  success,
  error,
  onClose,
  onRetry,
}: {
  open: boolean;
  step: number;
  success: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
}) {
  const { t } = useT();
  // Escape to close.
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  // Safety net: if "Hotovo!" state lingers > 15s without dismissal, surface an error.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!open) {
      setStuck(false);
      return;
    }
    if (!success) {
      setStuck(false);
      return;
    }
    const casovac = window.setTimeout(() => setStuck(true), 15000);
    return () => window.clearTimeout(casovac);
  }, [open, success]);

  if (!open) return null;
  const steps = [
    t("Dokument nahraný"),
    t("AI analyzuje obsah…"),
    t("Extrahovanie položiek"),
    t("Príprava náhľadu"),
  ];
  const showError = !!error || stuck;
  const errorMessage = error ?? (stuck ? t("Načítanie výsledkov trvá príliš dlho.") : null);
  const allDone = !showError && (success || step >= 4);

  return (
    <div
      data-slot="dialog-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        data-slot="dialog-content"
        className="relative w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl animate-scale-in max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label={t("Zavrieť")}
          className="absolute right-2 top-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Indeterminate progress bar */}
        <div className="relative h-1.5 w-full overflow-hidden bg-muted">
          <div
            className={
              showError
                ? "absolute inset-y-0 left-0 w-full bg-destructive"
                : allDone
                  ? "absolute inset-y-0 left-0 w-full bg-primary transition-all duration-500"
                  : "absolute inset-y-0 left-0 bg-primary"
            }
            style={
              showError || allDone
                ? undefined
                : { animation: "scanbar 1.4s ease-in-out infinite", width: "40%" }
            }
          />
        </div>

        <div className="flex flex-col items-center gap-4 px-6 pt-6 pb-2 text-center">
          <div
            className={
              "relative flex h-16 w-16 items-center justify-center rounded-2xl " +
              (showError ? "bg-destructive/15" : allDone ? "bg-primary/15" : "bg-primary/10")
            }
          >
            {showError ? (
              <AlertCircle className="h-8 w-8 text-destructive" strokeWidth={2.5} />
            ) : allDone ? (
              <Check className="h-8 w-8 text-primary animate-scale-in" strokeWidth={3} />
            ) : (
              <>
                <ScanLine className="h-8 w-8 text-primary animate-pulse" />
                <Sparkles className="absolute -right-1 -top-1 h-4 w-4 text-primary animate-pulse" />
              </>
            )}
          </div>
          <div>
            <div className="text-base font-semibold">
              {showError
                ? t("Skenovanie zlyhalo")
                : allDone
                  ? t("Hotovo!")
                  : t("Skenujem dodací list")}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              {showError
                ? errorMessage
                : allDone
                  ? t("Načítavam výsledky…")
                  : t("Zvyčajne 20–40 sekúnd")}
            </div>
          </div>
        </div>

        {!showError && (
          <ul className="space-y-2 px-6 pb-6 pt-4 text-sm">
            {steps.map((label, i) => {
              const done = allDone || step > i;
              const active = !allDone && step === i;
              return (
                <li key={i} className="flex items-center gap-3">
                  <span
                    className={
                      "flex h-6 w-6 flex-none items-center justify-center rounded-full border transition-colors " +
                      (done
                        ? "border-primary bg-primary text-primary-foreground"
                        : active
                          ? "border-primary/50 bg-primary/10 text-primary-hover"
                          : "border-border bg-background text-muted-foreground")
                    }
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : active ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                    )}
                  </span>
                  <span
                    className={
                      done
                        ? "text-foreground"
                        : active
                          ? "font-medium text-foreground"
                          : "text-muted-foreground"
                    }
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {showError && (
          <div className="flex justify-end gap-2 px-6 pb-6 pt-4">
            <button
              onClick={onClose}
              className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              {t("Zavrieť")}
            </button>
            <button
              onClick={() => {
                onClose();
                onRetry();
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <RefreshCw className="h-3.5 w-3.5" /> {t("Skúsiť znova")}
            </button>
          </div>
        )}

        {allDone && (
          <div className="pointer-events-none absolute inset-0 animate-fade-in bg-primary/10" />
        )}
      </div>

      <style>{`
        @keyframes scanbar {
          0% { transform: translateX(-100%); width: 40%; }
          50% { width: 60%; }
          100% { transform: translateX(350%); width: 40%; }
        }
      `}</style>
    </div>
  );
}

function matchExistingProduct(item: DeliveryNoteItem, products: ProductOption[]): string | null {
  if (item.code) {
    const byCode = products.find(
      (p) => p.code && p.code.toLowerCase() === item.code!.toLowerCase(),
    );
    if (byCode) return byCode.id;
  }
  const nm = item.name.toLowerCase().trim();
  const exact = products.find((p) => p.name.toLowerCase() === nm);
  if (exact) return exact.id;
  const partial = products.find((p) => nm.length > 3 && p.name.toLowerCase().includes(nm));
  return partial?.id ?? null;
}
