import { udajeMailuFaktury } from "@/lib/mobile/mail-faktury";
import { normalizuj } from "@/lib/faktero/hladanie-text";
import { hladajTolerantne } from "@/lib/faktero/hladanie-tolerantne";
import { useEffect, useMemo, useRef, useState } from "react";
import { VyberPoznamky } from "./DokladOznacenie";
import { SablonaMailu, type VybranaSablona } from "./SablonaMailu";
import { vlozDoPoznamky } from "@/lib/faktero/preddefinovane-poznamky";
import { useDatumPredOdoslanim } from "./datum-pred-odoslanim";
import { OdoslanieEfaktury } from "./OdoslanieEfaktury";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useOperacia } from "@/lib/mobile/server-most";
import { toast } from "sonner";
import {
  Building2,
  Check,
  CheckCircle2,
  CloudOff,
  ExternalLink,
  Mail,
  Package,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cenaZPodkladov, PRAZDNE_PODKLADY, type Podklady } from "@/lib/faktero/ceny";
import {
  historickeSadzby,
  sadzbyKrajiny,
  DEFAULT_VAT_RATE,
  zoradSadzby,
} from "@/lib/faktero/vat-rates";
import { friendlyError } from "@/lib/faktero/plan-error";
import { HlavneTlacidlo, MobilObrazovka, Pracujem, VelkeTlacidlo } from "./MobilChrome";
import type { OdlozenaFaktura } from "@/lib/mobile/faktury-fronta";
import {
  jeKonfliktOpravy,
  pouzitelneRiadky,
  riadkyNaZapis,
  suctyFaktury,
} from "@/lib/mobile/faktura-uprava";
import { otvorPdfFaktury, zdielajPdfFaktury } from "./pdf-faktury";
import { useVystupAppky } from "@/lib/mobile/vystup";
import { PoznamkaVystupu } from "./PoznamkaVystupu";
import { formatovacMeny } from "@/lib/faktero/mena";
import {
  cennikVInejMene,
  menyNaVyber,
  zalohaVMeneFaktury,
  zalohaZOpravy,
  type ZalohaFaktury,
} from "@/lib/mobile/faktura-mena";

import { useKrajinaDane } from "@/lib/faktero/krajina-firmy";
import { pomenovanieDobropisu } from "@/lib/i18n/dobropis-de";
import { usePreklad } from "@/lib/mobile/preklady/hook";
import { navrhRezimuDph, type NavrhRezimu } from "@/lib/faktero/rezim-odberatela";
import { SectionHeader, StepIndicator } from "./ui";
import {
  kodyUpozorneni,
  odberatelNaZapis,
  odberatelZAdresara,
  odberatelZFaktury,
  type OdberatelFaktury,
} from "@/lib/faktero/odberatel-faktury";
import { dnesBratislava, posunDni } from "@/lib/faktero/datum-vystavenia";
/**
 * Vystavenie faktúry v telefóne.
 *
 * Webový formulár má tri desiatky polí — na malej obrazovke sa v ňom nedá
 * pracovať. Tu sú tri kroky a v každom jediná otázka: komu, za čo, kedy
 * splatné. Zvyšok sa dopĺňa sám z firmy a z cenníka; keď treba viac, faktúra
 * sa doupraví na webe.
 */

export type Odberatel = {
  id: string;
  name: string;
  email: string | null;
  ico: string | null;
  dic: string | null;
  ic_dph: string | null;
  street: string | null;
  city: string | null;
  zip: string | null;
  country: string | null;
  discount_percent: number | null;
  price_group_id: string | null;
};

type Produkt = { id: string; name: string; unit: string; unit_price: number; vat_rate: number };

type Podkladove = {
  firma: { id: string; name: string; platcaDph: boolean; mena: string; maIban: boolean };
  odberatelia: Odberatel[];
  produkty: Produkt[];
};

export type Riadok = {
  key: string;
  name: string;
  /** Podrobnejší rozpis pod názvom — na PDF sa vytlačí pod položkou. */
  popis?: string;
  quantity: string;
  unit: string;
  unit_price: string;
  vat_rate: number;
  product_id: string | null;
  /** Prečo je cena taká — z dohodnutej ceny, zľavy alebo akcie. */
  dovod?: string | null;
};

type Krok = "odberatel" | "polozky" | "suhrn" | "hotovo" | "odlozena";

/** „12,50" aj „12.50" — na telefóne sa píše desatinná čiarka. */
export function cislo(v: string): number {
  const n = Number(String(v).replace(",", ".").trim());
  return Number.isFinite(n) ? n : 0;
}

export function suma(n: number, mena = "EUR", loc = "sk-SK"): string {
  return formatovacMeny(mena, loc)(n);
}

/** „2026-08-11" → „11. 8. 2026" — ISO tvar nikto nečíta ako dátum. */
export function datumSk(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : v;
}

export function dnes(): string {
  return dnesBratislava();
}

/** Splatnosť a platnosť: kalendárne dni, bez posunu časového pásma. */
export function oDni(od: string, dni: number): string {
  return posunDni(od, dni);
}

/**
 * Zúčtovaná záloha opravovanej faktúry — čísla záloh z `invoice_advances`,
 * suma z hlavičky. Číta sa pod RLS; chyba čítania len skryje riadok zálohy.
 */
async function zalohaOpravy(
  invoiceId: string,
  f: { advance_invoice_id?: string | null; advance_amount?: number | null },
): Promise<ZalohaFaktury | null> {
  if (!(Number(f.advance_amount) > 0)) return null;
  const { data: odpocty } = await supabase
    .from("invoice_advances")
    .select("advance_invoice_id")
    .eq("invoice_id", invoiceId);
  const idcka = [
    ...new Set(
      [...(odpocty ?? []).map((o) => o.advance_invoice_id), f.advance_invoice_id].filter(
        (x): x is string => !!x,
      ),
    ),
  ];
  const { data: zalohy } = idcka.length
    ? await supabase.from("invoices").select("id, invoice_number").in("id", idcka)
    : { data: [] as { id: string; invoice_number: string }[] };
  const cislo = new Map((zalohy ?? []).map((z) => [z.id, z.invoice_number]));
  const zoznam = (odpocty?.length ? odpocty.map((o) => o.advance_invoice_id) : idcka).map(
    (id) => ({ advance_invoice_id: id, invoice_number: cislo.get(id) ?? null }),
  );
  return zalohaZOpravy(f, zoznam);
}

export function prazdnyRiadok(sadzba: number): Riadok {
  return {
    key: Math.random().toString(36).slice(2),
    name: "",
    quantity: "1",
    unit: "ks",
    unit_price: "",
    vat_rate: sadzba,
    product_id: null,
  };
}

export function NovaFaktura({
  firma,
  onSpat,
  onHotovo,
  upravuje,
}: {
  firma: { id: string; name: string };
  onSpat: () => void;
  /** Po vystavení vedieme človeka do zoznamu — nech vidí, že faktúra existuje. */
  onHotovo: () => void;
  /**
   * Oprava už vystavenej faktúry.
   *
   * Je to tá istá obrazovka zámerne: keby mala oprava vlastnú, museli by sa v
   * nej znova napísať položky, cenník aj súčty — a rozišli by sa. Odberateľ sa
   * pritom nemení (rovnako ako na webe), takže sa začína rovno položkami.
   */
  upravuje?: { id: string; invoice_number: string };
}) {
  const { t, locale: loc } = usePreklad();
  const nacitajPodklady = useOperacia("faktura-podklady");
  const nacitajCennik = useOperacia("cennik-kontext");
  const nacitajPoslednu = useOperacia("faktura-posledna");
  const vystav = useOperacia("faktura-vystav");

  /* Sadzby DPH vyplývajú z krajiny registrácie firmy, nenastavujú sa ručne. */

  const krajina = useKrajinaDane();

  const [podklady, setPodklady] = useState<Podkladove | null>(null);
  const [krok, setKrok] = useState<Krok>("odberatel");
  const [odberatel, setOdberatel] = useState<Odberatel | null>(null);
  const [cennik, setCennik] = useState<Podklady>(PRAZDNE_PODKLADY);
  const [riadky, setRiadky] = useState<Riadok[]>([]);
  const [vystavenie, setVystavenie] = useState(dnes());
  const [splatnost, setSplatnost] = useState(oDni(dnes(), 14));
  const [uhrada, setUhrada] = useState<"bank_transfer" | "cash" | "card">("bank_transfer");
  const [poznamka, setPoznamka] = useState("");
  const [poznamkaNad, setPoznamkaNad] = useState("");
  /*
    Zálohová faktúra nie je daňový doklad a má vlastnú radu čísel. Dobropis
    v telefóne nerobíme — ten opravuje konkrétnu faktúru a patrí na web.
  */
  const [druh, setDruh] = useState<"regular" | "proforma">("regular");
  /** Zúčtovaná záloha — ktorá zálohová faktúra sa od tejto odpočíta. */
  const [zaloha, setZaloha] = useState<ZalohaFaktury | null>(null);
  /* Posledná faktúra toho istého odberateľa — ponúkne sa na zopakovanie. */
  const [posledna, setPosledna] = useState<{
    invoice_number: string;
    issue_date: string;
    polozky: {
      name: string;
      quantity: number;
      unit: string | null;
      unit_price: number;
      vat_rate: number;
      product_id: string | null;
    }[];
  } | null>(null);
  const [ukladam, setUkladam] = useState(false);
  const [hotova, setHotova] = useState<{
    id: string;
    invoice_number: string;
    total: number;
    currency: string;
    customer_email: string | null;
  } | null>(null);
  /** Faktúra vystavená bez signálu — leží v telefóne a čaká na odoslanie. */
  const [odlozena, setOdlozena] = useState<OdlozenaFaktura | null>(null);
  /*
    Oprava: odberateľ, ako je na faktúre (kópia), a či už odišla cez eFaktúru.
    Podľa toho sa pri zmene odberateľa ukážu upozornenia.
  */
  const [povodny, setPovodny] = useState<OdberatelFaktury | null>(null);
  const [povodnaFaktura, setPovodnaFaktura] = useState<{
    status: string;
    reverse_charge: boolean;
    job_id: string | null;
    efaktura: boolean;
    /** Kedy sa faktúra naposledy zmenila — oprava sa zapíše, len ak sa odvtedy nezmenila. */
    updated_at: string | null;
    /** Mena faktúry — oprava ju nemení (faktúra v € ostáva v €, aj keď firma fakturuje v Kč). */
    currency: string | null;
    /** Spôsob zaokrúhlenia faktúry — súčty opravy sa počítajú rovnako ako pri vystavení. */
    rounding_mode: string | null;
  } | null>(null);
  /**
   * Mena novej faktúry. Predvolená je mena firmy; `null` = ešte nezvolená,
   * takže sa berie mena firmy aj po neskoršom načítaní podkladov.
   */
  const [zvolenaMena, setZvolenaMena] = useState<string | null>(null);
  /** Odberateľ sa mení z obrazovky Kontrola — po výbere sa vráti späť na ňu. */
  const [meniOdberatela, setMeniOdberatela] = useState(false);

  const platca = podklady?.firma.platcaDph ?? true;
  const menaFirmy = podklady?.firma.mena ?? "EUR";
  /* Oprava: mena opravovanej faktúry; nová faktúra: zvolená, inak mena firmy. */
  const mena = upravuje
    ? (povodnaFaktura?.currency ?? menaFirmy)
    : (zvolenaMena ?? menaFirmy);
  const zakladnaSadzba = platca ? sadzbyKrajiny(krajina)[0] : 0;

  /*
    Firma s IČ DPH iného štátu EÚ alebo odberateľ mimo EÚ: faktúra ide bez DPH
    (dodanie do EÚ, vývoz). Návrh sa dá na obrazovke Kontrola vypnúť. Oprava
    existujúcej faktúry režim nemení.
  */
  const navrhRezimu: NavrhRezimu = navrhRezimuDph({
    krajinaFirmy: krajina,
    platitel: platca,
    odberatel,
  });
  const [bezDphPodlaOdberatela, setBezDphPodlaOdberatela] = useState(true);
  const [plnenieBezDph, setPlnenieBezDph] = useState<"sluzba" | "tovar">("sluzba");
  const navrhBezDph =
    !upravuje && (navrhRezimu.druh === "eu_b2b" || navrhRezimu.druh === "mimo_eu");
  const bezDph = navrhBezDph && bezDphPodlaOdberatela;

  useEffect(() => {
    (async () => {
      const { ulozDoPamate, zPamate } = await import("@/lib/mobile/jazdy-lokalne");
      const kluc = `podklady-faktury:${firma.id}`;
      try {
        const p = (await nacitajPodklady({ data: { company_id: firma.id } })) as Podkladove;
        setPodklady(p);
        void ulozDoPamate(kluc, p);
      } catch (e: any) {
        /*
          Bez odberateľov sa faktúra nedá ani začať — a práve bez signálu ju
          človek potrebuje. Preto sa berie posledný známy zoznam. Nové ceny v
          ňom nie sú, ale odberateľ a jeho údaje sa menia zriedka.
        */
        const zapamatane = await zPamate<Podkladove>(kluc);
        if (zapamatane?.hodnota?.odberatelia?.length) {
          setPodklady(zapamatane.hodnota);
          toast.message(t("nf.bezPripojenia"), {
            description: new Date(zapamatane.kedy).toLocaleString(loc),
          });
          return;
        }
        const { isOnline } = await import("@/lib/mobile/offline-queue");
        toast.error(
          (await isOnline())
            ? (e?.message ?? t("nf.chybaPodkladov"))
            : t("nf.bezPripojeniaVystavit"),
          { duration: 7000 },
        );
        onSpat();
      }
    })();
    // eslint-disable-next-line
  }, [firma.id]);

  /*
    Oprava: doťahujú sa hlavička aj položky. Ide to cez `supabase` a nie cez
    serverovú operáciu — čítanie stráži RLS a appka tu nepotrebuje nič navyše.
  */
  useEffect(() => {
    if (!upravuje || !podklady) return;
    let zrusene = false;
    (async () => {
      const [{ data: f, error: chybaF }, { data: polozky }, { data: ef }] = await Promise.all([
        supabase
          .from("invoices")
          .select(
            "customer_id, customer_name, customer_ico, customer_dic, customer_ic_dph, customer_street, customer_city, customer_zip, customer_country, customer_email, issue_date, due_date, payment_method, notes, intro_note, status, reverse_charge, job_id, updated_at, currency, rounding_mode, advance_invoice_id, advance_amount",
          )
          .eq("id", upravuje.id)
          .single(),
        supabase
          .from("invoice_items")
          .select("name, description, quantity, unit, unit_price, vat_rate, product_id")
          .eq("invoice_id", upravuje.id)
          .order("position"),
        supabase.from("efaktura_documents").select("id").eq("invoice_id", upravuje.id).limit(1),
      ]);
      if (zrusene) return;
      if (chybaF || !f) {
        toast.error(t("nf.chybaNacitania"));
        onSpat();
        return;
      }
      const o =
        podklady.odberatelia.find((x) => x.id === f.customer_id) ??
        ({ id: f.customer_id, name: f.customer_name || t("nf.odberatel") } as Odberatel);
      setOdberatel(o);
      setPovodny(odberatelZFaktury(f));
      setPovodnaFaktura({
        status: String(f.status),
        reverse_charge: !!(f as any).reverse_charge,
        job_id: (f as any).job_id ?? null,
        efaktura: (ef ?? []).length > 0,
        updated_at: (f as any).updated_at ?? null,
        currency: (f as any).currency ?? null,
        rounding_mode: (f as any).rounding_mode ?? null,
      });
      /*
        Zúčtovaná záloha: oprava ju nemení (advance_amount ostáva v hlavičke),
        ale Kontrola ju musí ukázať, inak by „na úhradu“ vyzeralo ako celá suma.
      */
      void zalohaOpravy(upravuje.id, f as any)
        .then((z) => {
          if (!zrusene) setZaloha(z);
        })
        .catch(() => {});
      setVystavenie(f.issue_date ?? dnes());
      setSplatnost(f.due_date ?? oDni(dnes(), 14));
      setUhrada((f.payment_method as typeof uhrada) ?? "bank_transfer");
      setPoznamka(f.notes ?? "");
      setPoznamkaNad((f as any).intro_note ?? "");
      setRiadky(
        (polozky ?? []).map((r: any) => ({
          key: Math.random().toString(36).slice(2),
          name: r.name ?? "",
          popis: r.description ?? "",
          quantity: String(r.quantity ?? 1).replace(".", ","),
          unit: r.unit || "ks",
          unit_price: String(r.unit_price ?? 0).replace(".", ","),
          vat_rate: Number(r.vat_rate ?? 0),
          product_id: r.product_id ?? null,
          dovod: null,
        })),
      );
      setKrok("polozky");
    })();
    return () => {
      zrusene = true;
    };
    // eslint-disable-next-line
  }, [upravuje?.id, podklady]);

  /* Cenník sa načíta až keď je známy odberateľ — dohodnuté ceny a zľavy sú jeho. */
  async function vyberOdberatela(o: Odberatel) {
    setOdberatel(o);
    // Pri oprave sa mení len odberateľ — položky ostávajú, vráti sa na Kontrolu.
    if (meniOdberatela) {
      setMeniOdberatela(false);
      setKrok("suhrn");
      return;
    }
    setKrok("polozky");
    if (riadky.length === 0) setRiadky([prazdnyRiadok(zakladnaSadzba)]);
    setPosledna(null);
    nacitajPoslednu({ data: { company_id: firma.id, customer_id: o.id } })
      .then((r: any) => setPosledna(r?.polozky?.length ? r : null))
      .catch(() => setPosledna(null));
    try {
      const p = (await nacitajCennik({
        data: { company_id: firma.id, customer_id: o.id, datum: vystavenie },
      })) as Podklady;
      setCennik(p);
    } catch {
      // Bez cenníka sa fakturuje za základnú cenu — to je horšie, ale nie chyba.
      setCennik(PRAZDNE_PODKLADY);
    }
  }

  function pridajProdukt(p: Produkt) {
    const v = cenaZPodkladov(cennik, { id: p.id, unit_price: p.unit_price }, 1);
    setRiadky((r) => [
      ...r.filter((x) => x.name || x.unit_price),
      {
        key: Math.random().toString(36).slice(2),
        name: p.name,
        quantity: "1",
        unit: p.unit || "ks",
        // Desatinná čiarka — inak sa v poli mieša „2.36" s tým, čo človek píše.
        unit_price: String(v.cena).replace(".", ","),
        vat_rate: platca ? p.vat_rate : 0,
        product_id: p.id,
        dovod: v.zdroj === "zakladna" ? null : v.dovod,
      },
    ]);
  }

  /** Prevezme riadky z poslednej faktúry — ceny aj sadzby ostávajú tie isté. */
  function zopakujPoslednu() {
    if (!posledna) return;
    setRiadky(
      posledna.polozky.map((p) => ({
        key: Math.random().toString(36).slice(2),
        name: p.name,
        quantity: String(p.quantity).replace(".", ","),
        unit: p.unit || "ks",
        unit_price: String(p.unit_price).replace(".", ","),
        vat_rate: platca ? Number(p.vat_rate) : 0,
        product_id: p.product_id,
        dovod: t("nf.zFaktury", { cislo: posledna.invoice_number }),
      })),
    );
    toast.success(t("nf.polozkyZFaktury", { cislo: posledna.invoice_number }));
  }

  function zmen(key: string, patch: Partial<Riadok>) {
    setRiadky((r) => r.map((x) => (x.key === key ? { ...x, ...patch, dovod: null } : x)));
  }

  /* Opravovaná faktúra: spôsob zaokrúhlenia, prenesenie na celej faktúre a mena. */
  const nastaveniaOpravy = {
    rounding_mode: povodnaFaktura?.rounding_mode ?? null,
    reverse_charge: !!povodnaFaktura?.reverse_charge,
    mena,
  };

  /**
   * Riadky opravy na zápis. Pri prenesení na celej faktúre ide na riadky
   * sadzba 0 — DPH na faktúre s prenesením odmietne spúšťač v databáze.
   */
  function vstupyOpravy(zoznam: Riadok[]) {
    return zoznam.map((x) => ({
      name: x.name,
      description: x.popis?.trim() || null,
      quantity: cislo(x.quantity),
      unit: x.unit || "ks",
      unit_price: cislo(x.unit_price),
      vat_rate: platca && !povodnaFaktura?.reverse_charge ? x.vat_rate : 0,
      product_id: x.product_id,
    }));
  }

  // Záporné množstvo (vrátenie, odpočet) je platný riadok — vypadne len nulové.
  const pouzitelne = pouzitelneRiadky(riadky);

  const sucty = useMemo(() => {
    /*
      Oprava: súčty tou istou funkciou ako web (`sumyFormulara`) — so
      spôsobom zaokrúhlenia a prenesením opravovanej faktúry. Z tých istých
      riadkov, ktoré sa uložia (`pouzitelne`, bez prázdnych a nulových) —
      uloží sa presne to, čo človek vidí.
    */
    if (upravuje && povodnaFaktura) {
      const s = suctyFaktury(vstupyOpravy(pouzitelne), nastaveniaOpravy);
      return { zaklad: s.subtotal, dph: s.vat_total, spolu: s.total };
    }
    let zaklad = 0;
    let dph = 0;
    for (const r of riadky) {
      const s = +(cislo(r.quantity) * cislo(r.unit_price)).toFixed(2);
      zaklad += s;
      dph += bezDph ? 0 : +((s * r.vat_rate) / 100).toFixed(2);
    }
    return { zaklad: +zaklad.toFixed(2), dph: +dph.toFixed(2), spolu: +(zaklad + dph).toFixed(2) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riadky, bezDph, upravuje, povodnaFaktura, mena]);


  /**
   * Uloženie opravy.
   *
   * Položky sa nezlučujú, ale prepíšu — je to to isté, čo robí web, a pri
   * dvoch rovnakých riadkoch je to jediné, čo dá predvídateľný výsledok.
   * Súčty počíta appka, aby sedeli s tým, čo mal človek pred očami.
   */
  async function ulozUpravu() {
    if (!upravuje) return;
    const vstupy = vstupyOpravy(pouzitelne);
    const s = suctyFaktury(vstupy, nastaveniaOpravy);

    setUkladam(true);
    try {
      /*
        Iný odberateľ: na faktúru ide celá jeho kópia z adresára, rovnako ako
        pri vystavení. Zákazka patrí odberateľovi — cudzia sa z faktúry odoberie.
      */
      let zmenaOdberatela: Record<string, unknown> = {};
      if (odberatel && povodny && odberatel.id !== povodny.customer_id) {
        zmenaOdberatela = odberatelNaZapis(odberatelZAdresara(odberatel));
        const jobId = povodnaFaktura?.job_id;
        if (jobId) {
          const { data: z } = await supabase
            .from("jobs")
            .select("customer_id")
            .eq("id", jobId)
            .maybeSingle();
          if (z?.customer_id && z.customer_id !== odberatel.id) {
            zmenaOdberatela.job_id = null;
            toast.message(t("nf.zakazkaOdobrata"));
          }
        }
      }
      /*
        Hlavička aj položky idú naraz jednou funkciou databázy, v jednej
        transakcii. Predtým to boli tri zápisy za sebou: výpadok signálu medzi
        nimi nechal faktúru s novými súčtami a bez položiek. A zapíše sa len
        vtedy, keď sa faktúra od načítania nezmenila — inak by oprava z
        telefónu ticho prepísala, čo medzitým niekto opravil na webe.
      */
      const { error: chybaOpravy } = await supabase.rpc("uloz_upravu_faktury", {
        p_id: upravuje.id,
        p_povodne_upravena: povodnaFaktura?.updated_at ?? null,
        p_hlavicka: {
          issue_date: vystavenie,
          due_date: splatnost,
          payment_method: uhrada,
          notes: poznamka.trim() || null,
          intro_note: poznamkaNad.trim() || null,
          subtotal: s.subtotal,
          vat_total: s.vat_total,
          total: s.total,
          ...zmenaOdberatela,
        },
        p_polozky: riadkyNaZapis(upravuje.id, vstupy),
      });
      if (chybaOpravy) {
        if (jeKonfliktOpravy(chybaOpravy)) {
          // Späť do zoznamu — po otvorení sa faktúra načíta už s novými údajmi.
          toast.error(t("nf.zmenenaInde"), { duration: 10000 });
          onHotovo();
          return;
        }
        throw new Error(chybaOpravy.message);
      }

      toast.success(t("nf.opravena", { cislo: upravuje.invoice_number }));
      onHotovo();
    } catch (e: any) {
      toast.error(friendlyError(e, t("nf.chybaZmien")));
    } finally {
      setUkladam(false);
    }
  }

  async function uloz() {
    if (!odberatel) return;
    /* Povinný je text nad položkami, samotné položky nie. */
    if (!poznamkaNad.trim()) {
      toast.error(t("nf.textNadPovinny"));
      return;
    }
    if (splatnost < vystavenie) {
      toast.error(t("nf.splatnostSkor"));
      return;
    }
    /*
      Oprava nemá offline vetvu: mení sa doklad, ktorý už existuje na serveri,
      a odkladať takú zmenu do fronty by znamenalo prepisovať niečo, čo medzitým
      mohol zmeniť niekto iný.
    */
    if (upravuje) {
      const { isOnline } = await import("@/lib/mobile/offline-queue");
      if (!(await isOnline())) {
        toast.error(t("nf.opravaBezPripojenia"));
        return;
      }
      await ulozUpravu();
      return;
    }
    const vstup = {
      company_id: firma.id,
      customer_id: odberatel.id,
      issue_date: vystavenie,
      due_date: splatnost,
      payment_method: uhrada,
      currency: mena,
      notes: poznamka.trim() || null,
      intro_note: poznamkaNad.trim() || null,
      type: druh,
      advance_invoice_id: zaloha?.id ?? null,
      advance_amount: zaloha ? zaloha.total : null,
      // Režim výslovne — server by ho inak odhadoval sám.
      ...(bezDph
        ? {
            reverse_charge: true,
            reverse_charge_type:
              navrhRezimu.druh === "eu_b2b" ? ("eu_b2b" as const) : ("export" as const),
            eu_plnenie: plnenieBezDph,
          }
        : { reverse_charge: false }),
      items: pouzitelne.map((x) => ({
        name: x.name.trim(),
        description: x.popis?.trim() || null,
        quantity: cislo(x.quantity),
        unit: x.unit || "ks",
        unit_price: cislo(x.unit_price),
        vat_rate: platca && !bezDph ? x.vat_rate : 0,
        product_id: x.product_id,
      })),
    };

    /**
     * Bez signálu sa faktúra odloží do telefónu a odošle sa sama, keď sa
     * pripojenie vráti. Keď má človek zapnuté vydávanie s číslom, dostane
     * rovno aj číslo z rezervovaných — vtedy sa dá doklad odovzdať na mieste.
     */
    async function odloz() {
      const { zaradFakturu } = await import("@/lib/mobile/faktury-fronta");
      const z = zaradFakturu(firma.id, vstup, {
        odberatel: odberatel!.name,
        spolu: sucty.spolu,
      });
      setOdlozena(z);
      setKrok("odlozena");
    }

    setUkladam(true);
    try {
      const { isOnline } = await import("@/lib/mobile/offline-queue");
      if (!(await isOnline())) {
        /*
          Odložiť sa dá len bežná faktúra. Zálohová má vlastnú radu čísel a
          rezervované čísla sú z tej bežnej — odložená zálohová by si buď vzala
          cudzie číslo, alebo by ostala visieť bez neho.
        */
        if (druh === "proforma") {
          setUkladam(false);
          toast.error(t("nf.zalohovaBezPripojenia"));
          return;
        }
        await odloz();
        return;
      }
      const r = (await vystav({ data: vstup })) as any;
      setHotova(r);
      setKrok("hotovo");
    } catch (e: any) {
      // Signál mohol vypadnúť práve teraz — vtedy sa faktúra neztráca, ale
      // odloží. Ozajstnú chybu servera (chýbajúci odberateľ, limit plánu)
      // treba naopak povedať, nie ju zamiesť do fronty.
      const { isOnline } = await import("@/lib/mobile/offline-queue");
      if (!(await isOnline())) {
        await odloz();
      } else {
        toast.error(friendlyError(e, t("nf.chybaVystavenia")));
      }
    } finally {
      setUkladam(false);
    }
  }

  if (!podklady) return <Pracujem text={t("nf.nacitavamOdberatelov")} />;
  if (ukladam) return <Pracujem text={upravuje ? t("nf.ukladamZmeny") : t("nf.vystavujem")} />;

  if (krok === "hotovo" && hotova) {
    return <Vystavena faktura={hotova} firmaId={firma.id} druh={druh} onHotovo={onHotovo} />;
  }

  if (krok === "odlozena" && odlozena) {
    return <Odlozena faktura={odlozena} mena={mena} onHotovo={onHotovo} />;
  }

  if (krok === "odberatel") {
    return (
      <KrokOdberatel
        zmena={meniOdberatela && upravuje ? { invoice_number: upravuje.invoice_number } : undefined}
        firma={firma}
        druh={druh}
        setDruh={setDruh}
        odberatelia={podklady.odberatelia}
        onSpat={() => {
          if (meniOdberatela) {
            setMeniOdberatela(false);
            setKrok("suhrn");
          } else onSpat();
        }}
        onVyber={vyberOdberatela}
        onPridany={(o) => {
          setPodklady({ ...podklady, odberatelia: [o, ...podklady.odberatelia] });
          vyberOdberatela(o);
        }}
      />
    );
  }

  if (krok === "polozky") {
    return (
      <KrokPolozky
        uprava={upravuje}
        odberatel={odberatel!}
        produkty={podklady.produkty}
        riadky={riadky}
        platca={platca}
        mena={mena}
        sucty={sucty}
        onSpat={() => (upravuje ? onSpat() : setKrok("odberatel"))}
        onPridajProdukt={pridajProdukt}
        onPridajVlastnu={() => setRiadky((r) => [...r, prazdnyRiadok(zakladnaSadzba)])}
        posledna={posledna}
        onZopakuj={zopakujPoslednu}
        onZmen={zmen}
        onZmaz={(key) => setRiadky((r) => r.filter((x) => x.key !== key))}
        onDalej={() => setKrok("suhrn")}
        pocetPouzitelnych={pouzitelne.length}
      />
    );
  }

  return (
    <KrokSuhrn
      uprava={upravuje}
      odberatel={odberatel!}
      mena={mena}
      platca={platca}
      sucty={sucty}
      pocetPoloziek={pouzitelne.length}
      vystavenie={vystavenie}
      setVystavenie={setVystavenie}
      splatnost={splatnost}
      setSplatnost={setSplatnost}
      uhrada={uhrada}
      setUhrada={setUhrada}
      druh={druh}
      firmaId={firma.id}
      zaloha={zaloha}
      setZaloha={setZaloha}
      menaFirmy={menaFirmy}
      setMena={
        upravuje
          ? undefined
          : (m: string) => {
              setZvolenaMena(m);
              // Odpočítať sa dá len záloha v mene faktúry — vybraná v inej mene odpadne.
              if (m.toUpperCase() !== mena.toUpperCase()) setZaloha(null);
            }
      }
      cennikVInejMene={!upravuje && cennikVInejMene(pouzitelne, mena, menaFirmy)}
      poznamkaNad={poznamkaNad}
      setPoznamkaNad={setPoznamkaNad}
      poznamka={poznamka}
      setPoznamka={setPoznamka}
      maIban={podklady.firma.maIban}
      rezimBezDph={
        navrhBezDph
          ? {
              navrh: navrhRezimu,
              zapnute: bezDphPodlaOdberatela,
              setZapnute: setBezDphPodlaOdberatela,
              plnenie: plnenieBezDph,
              setPlnenie: setPlnenieBezDph,
            }
          : null
      }
      onSpat={() => setKrok("polozky")}
      onUloz={uloz}
      onZmenOdberatela={
        upravuje
          ? () => {
              setMeniOdberatela(true);
              setKrok("odberatel");
            }
          : undefined
      }
      povodnyOdberatel={
        upravuje && povodny && odberatel && odberatel.id !== povodny.customer_id
          ? povodny.customer_name
          : null
      }
      upozornenia={
        upravuje && povodny && povodnaFaktura && odberatel
          ? kodyUpozorneni({
              povodny,
              novy: odberatelZAdresara(odberatel),
              stav: povodnaFaktura.status,
              reverseCharge: povodnaFaktura.reverse_charge,
              efakturaOdoslana: povodnaFaktura.efaktura,
            })
          : []
      }
    />
  );
}

/* ------------------------- Krok 1: odberateľ ------------------------- */

function KrokOdberatel({
  zmena,
  firma,
  druh,
  setDruh,
  odberatelia,
  onSpat,
  onVyber,
  onPridany,
}: {
  firma: { id: string; name: string };
  druh: "regular" | "proforma";
  setDruh: (v: "regular" | "proforma") => void;
  odberatelia: Odberatel[];
  onSpat: () => void;
  onVyber: (o: Odberatel) => void;
  onPridany: (o: Odberatel) => void;
  /** Zmena odberateľa na opravovanej faktúre — bez druhu dokladu a krokov. */
  zmena?: { invoice_number: string };
}) {
  const { t, locale: loc } = usePreklad();
  const [hladanie, setHladanie] = useState("");
  const [novy, setNovy] = useState(false);

  const najdene = useMemo(() => {
    // Bez diakritiky a aj s preklepom („paler“ → PALIERA); presné zhody prvé.
    if (!hladanie.trim()) return odberatelia;
    return hladajTolerantne(odberatelia, hladanie, (o) => ({
      nazov: o.name,
      identifikatory: [o.ico],
      dalsie: [o.city],
    }));
  }, [odberatelia, hladanie]);

  if (novy) {
    return (
      <NovyOdberatel
        companyId={firma.id}
        predvyplneneMeno={hladanie.trim()}
        onSpat={() => setNovy(false)}
        onPridany={onPridany}
      />
    );
  }

  return (
    <MobilObrazovka
      title={zmena ? t("nf.zmenaOdberatela") : t("nf.komuFakturujete")}
      subtitle={
        zmena
          ? t("nf.oprava", { cislo: zmena.invoice_number })
          : druh === "proforma"
            ? t("nf.krokZalohova")
            : t("nf.krok", { n: 1 })
      }
      onBack={onSpat}
    >
      {!zmena && (
        <StepIndicator
          aktivny={1}
          kroky={[t("nf.krokOdberatel"), t("nf.krokPolozky"), t("nf.krokKontrola")]}
        />
      )}
      {/*
        Druh dokladu patrí na začiatok — mení celý doklad, nielen jeho text.
        Zálohová faktúra nie je daňový doklad a číslo dostane z vlastnej rady,
        takže sa to nedá prepnúť až na konci.
      */}
      <div className={`mb-4 grid grid-cols-2 gap-2 ${zmena ? "hidden" : ""}`}>
        {(
          [
            ["regular", t("nf.faktura")],
            ["proforma", t("nf.zalohova")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setDruh(id)}
            className={`rounded-app border py-3 text-[14px] transition active:scale-[0.98] ${
              druh === id
                ? "border-app-zelena bg-app-zelena-jemna font-semibold text-app-zelena"
                : "border-app-ramik bg-app-karta"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {druh === "proforma" && !zmena && (
        <p className="mb-4 rounded-app-sm bg-app-pozadie px-3 py-2 text-[12px] leading-snug text-app-text-2">
          {t("nf.zalohovaVysvetlenie")}
        </p>
      )}

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-text-2" />
        <input
          value={hladanie}
          onChange={(e) => setHladanie(e.target.value)}
          placeholder={t("nf.hladatOdberatela")}
          className="w-full rounded-app border border-app-ramik bg-app-karta py-3 pl-9 pr-3 text-[15px] shadow-app"
        />
      </div>

      <button
        onClick={() => setNovy(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-app border border-dashed border-app-zelena/40 bg-app-zelena-jemna px-4 py-3 text-left active:bg-app-zelena-jemna"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-app-sm bg-app-zelena-jemna text-app-zelena">
          <UserPlus className="h-[18px] w-[18px]" />
        </span>
        <span className="text-[15px] font-medium text-app-zelena">{t("nf.novyOdberatel")}</span>
      </button>

      {najdene.length === 0 ? (
        <p className="py-10 text-center text-sm text-app-text-2">
          {hladanie ? t("nf.nicSaNenaslo") : t("nf.ziadnyOdberatel")}
        </p>
      ) : (
        <>
          <SectionHeader title={t("nf.vsetciOdberatelia")} />
          <div className="overflow-hidden rounded-app border border-app-ramik bg-app-karta shadow-app">
            {najdene.map((o, i) => (
              <button
                key={o.id}
                onClick={() => onVyber(o)}
                className={`flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-app-pozadie ${
                  i > 0 ? "border-t border-app-ramik" : ""
                }`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-app-sm bg-app-zelena-jemna text-app-zelena">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium leading-tight">
                    {o.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-app-text-2">
                    {[o.ico ? t("nf.icoS", { ico: o.ico }) : null, o.city]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </MobilObrazovka>
  );
}

/* ------------------------- Nový odberateľ ------------------------- */

export function NovyOdberatel({
  companyId,
  predvyplneneMeno,
  onSpat,
  onPridany,
}: {
  companyId: string;
  predvyplneneMeno: string;
  onSpat: () => void;
  onPridany: (o: Odberatel) => void;
}) {
  const { t, locale: loc } = usePreklad();
  const lookup = useOperacia("firma-podla-ica");
  const [f, setF] = useState({
    name: predvyplneneMeno,
    ico: "",
    dic: "",
    ic_dph: "",
    street: "",
    city: "",
    zip: "",
    email: "",
  });
  const [hladam, setHladam] = useState(false);
  const [ukladam, setUkladam] = useState(false);

  /*
   * Doplnenie z registra podľa IČO — na telefóne je to rozdiel medzi jedným
   * poľom a ôsmimi. Beží samo, len čo je IČO celé.
   */
  const posledne = useRef("");
  useEffect(() => {
    const ico = f.ico.replace(/\s+/g, "");
    if (!/^\d{8}$/.test(ico) || posledne.current === ico) return;
    posledne.current = ico;
    setHladam(true);
    lookup({ data: { ico } })
      .then((r: any) => {
        if (r?.status !== "ok" || !r.data) return;
        const d = r.data;
        setF((p) => ({
          ...p,
          name: p.name || d.name || "",
          dic: p.dic || d.dic || "",
          ic_dph: p.ic_dph || d.ic_dph || "",
          street: p.street || d.street || "",
          city: p.city || d.city || "",
          zip: p.zip || d.zip || "",
        }));
        toast.success(t("nf.udajeDoplnene"));
      })
      .catch(() => {})
      .finally(() => setHladam(false));
    // eslint-disable-next-line
  }, [f.ico]);

  async function uloz() {
    if (!f.name.trim()) return toast.error(t("nf.zadajteNazov"));
    setUkladam(true);
    // Bez siete zápis vyhodí; nezachytené by to nechalo tlačidlo navždy
    // v stave „ukladám".
    const { data, error } = await supabase
      .from("customers")
      .insert({
        company_id: companyId,
        name: f.name.trim(),
        ico: f.ico.trim() || null,
        dic: f.dic.trim() || null,
        ic_dph: f.ic_dph.trim() || null,
        street: f.street.trim() || null,
        city: f.city.trim() || null,
        zip: f.zip.trim() || null,
        country: "SK",
        email: f.email.trim() || null,
      })
      .select(
        "id, name, email, ico, dic, ic_dph, street, city, zip, country, discount_percent, price_group_id",
      )
      .single()
      .then(
        (r) => r,
        (e) => ({ data: null, error: e as any }),
      );
    setUkladam(false);
    if (error || !data) return toast.error(friendlyError(error, t("nf.chybaOdberatela")));
    toast.success(t("nf.odberatelPridany"));
    onPridany(data as Odberatel);
  }

  return (
    <MobilObrazovka
      title={t("nf.novyOdberatel")}
      onBack={onSpat}
      footer={
        <HlavneTlacidlo onClick={uloz} disabled={ukladam || !f.name.trim()}>
          {ukladam ? t("nf.ukladam") : t("nf.ulozitPokracovat")}
        </HlavneTlacidlo>
      }
    >
      <div className="space-y-3">
        <Pole
          label={t("nf.ico")}
          value={f.ico}
          onChange={(v) => setF({ ...f, ico: v })}
          inputMode="numeric"
          hint={hladam ? t("nf.hladamVRegistri") : t("nf.podlaIco")}
        />
        <Pole label={t("nf.nazov")} value={f.name} onChange={(v) => setF({ ...f, name: v })} />
        <Pole label={t("nf.ulica")} value={f.street} onChange={(v) => setF({ ...f, street: v })} />
        <div className="grid grid-cols-2 gap-3">
          <Pole label={t("nf.psc")} value={f.zip} onChange={(v) => setF({ ...f, zip: v })} />
          <Pole label={t("nf.mesto")} value={f.city} onChange={(v) => setF({ ...f, city: v })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Pole label={t("nf.dic")} value={f.dic} onChange={(v) => setF({ ...f, dic: v })} />
          <Pole
            label={t("nf.icDph")}
            value={f.ic_dph}
            onChange={(v) => setF({ ...f, ic_dph: v })}
          />
        </div>
        <Pole
          label={t("nf.emailPole")}
          value={f.email}
          onChange={(v) => setF({ ...f, email: v })}
          inputMode="email"
          hint={t("nf.email")}
        />
      </div>
    </MobilObrazovka>
  );
}

function Pole({
  label,
  value,
  onChange,
  hint,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  inputMode?: "numeric" | "email" | "decimal";
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-medium text-app-text-2">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={inputMode}
        autoCapitalize={inputMode ? "none" : "sentences"}
        autoCorrect="off"
        className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
      />
      {hint && <span className="mt-1 block text-[12px] text-app-text-2">{hint}</span>}
    </label>
  );
}

/* ------------------------- Krok 2: položky ------------------------- */

function KrokPolozky({
  uprava,
  odberatel,
  produkty,
  riadky,
  platca,
  mena,
  sucty,
  onSpat,
  onPridajProdukt,
  onPridajVlastnu,
  onZmen,
  onZmaz,
  onDalej,
  pocetPouzitelnych,
  posledna,
  onZopakuj,
}: {
  odberatel: Odberatel;
  produkty: Produkt[];
  riadky: Riadok[];
  platca: boolean;
  mena: string;
  sucty: { zaklad: number; dph: number; spolu: number };
  onSpat: () => void;
  onPridajProdukt: (p: Produkt) => void;
  onPridajVlastnu: () => void;
  onZmen: (key: string, patch: Partial<Riadok>) => void;
  onZmaz: (key: string) => void;
  onDalej: () => void;
  pocetPouzitelnych: number;
  posledna: { invoice_number: string; issue_date: string } | null;
  onZopakuj: () => void;
  /** Keď sa opravuje už vystavená faktúra, kroky sa nečíslujú — je len jeden. */
  uprava?: { invoice_number: string };
}) {
  const { t, locale: loc } = usePreklad();
  const [cennikOtvoreny, setCennikOtvoreny] = useState(false);

  return (
    <>
      <MobilObrazovka
        title={t("nf.zaCoFakturujete")}
        subtitle={
          uprava
            ? `${t("nf.oprava", { cislo: uprava.invoice_number })} · ${odberatel.name}`
            : `${t("nf.krok", { n: 2 })} · ${odberatel.name}`
        }
        onBack={onSpat}
        footer={
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-[15px]">
              <span className="text-app-text-2">{t("nf.spolu")}</span>
              <span className="text-[20px] font-semibold tabular-nums">
                {suma(sucty.spolu, mena, loc)}
              </span>
            </div>
            {/* Položky povinné nie sú — doklad môže znieť len na text nad nimi. */}
            <HlavneTlacidlo onClick={onDalej}>{t("nf.dalej")}</HlavneTlacidlo>
          </div>
        }
      >
        <div className="space-y-3">
          {riadky.map((r) => (
            <RiadokPolozky
              key={r.key}
              riadok={r}
              platca={platca}
              mena={mena}
              jediny={riadky.length === 1}
              onZmen={(patch) => onZmen(r.key, patch)}
              onZmaz={() => onZmaz(r.key)}
            />
          ))}

          {/*
            Ďalšia faktúra pre toho istého odberateľa býva kópiou predošlej —
            prepisovať tie isté riadky na telefóne je to najotravnejšie.
          */}
          {posledna && (
            <button
              onClick={onZopakuj}
              className="flex w-full items-center gap-3 rounded-app border border-dashed border-app-zelena/40 bg-app-zelena-jemna px-4 py-3 text-left active:bg-app-zelena-jemna"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-app-sm bg-app-zelena-jemna text-app-zelena">
                <RotateCcw className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium text-app-zelena">
                  {t("nf.zopakovatPoslednu")}
                </span>
                <span className="block truncate text-[13px] text-app-text-2">
                  {posledna.invoice_number} · {datumSk(posledna.issue_date)}
                </span>
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setCennikOtvoreny(true)}
              disabled={produkty.length === 0}
              className="flex items-center justify-center gap-2 rounded-app border border-app-ramik bg-app-karta px-3 py-3 text-[14px] font-medium shadow-app active:bg-app-pozadie disabled:opacity-50"
            >
              <Package className="h-4 w-4" /> {t("nf.zCennika")}
            </button>
            <button
              onClick={onPridajVlastnu}
              className="flex items-center justify-center gap-2 rounded-app border border-app-ramik bg-app-karta px-3 py-3 text-[14px] font-medium shadow-app active:bg-app-pozadie"
            >
              <Plus className="h-4 w-4" /> {t("nf.vlastna")}
            </button>
          </div>

          {platca && (
            <div className="rounded-app border border-app-ramik bg-app-karta p-4 text-[14px] shadow-app">
              <div className="flex justify-between">
                <span className="text-app-text-2">{t("nf.zaklad")}</span>
                <span className="tabular-nums">{suma(sucty.zaklad, mena, loc)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-app-text-2">{t("nf.dph")}</span>
                <span className="tabular-nums">{suma(sucty.dph, mena, loc)}</span>
              </div>
            </div>
          )}
        </div>
      </MobilObrazovka>

      {cennikOtvoreny && (
        <VyberProduktu
          produkty={produkty}
          mena={mena}
          onZavri={() => setCennikOtvoreny(false)}
          onVyber={(p) => {
            onPridajProdukt(p);
            setCennikOtvoreny(false);
          }}
        />
      )}
    </>
  );
}

export function RiadokPolozky({
  riadok,
  platca,
  mena,
  jediny,
  onZmen,
  onZmaz,
}: {
  riadok: Riadok;
  platca: boolean;
  mena: string;
  jediny: boolean;
  onZmen: (patch: Partial<Riadok>) => void;
  onZmaz: () => void;
}) {
  const { t, locale: loc } = usePreklad();
  // Vlastný hook aj tu: odpoveď je zapamätaná, takže to nie je dotaz navyše.
  const krajina = useKrajinaDane();
  const zaklad = +(cislo(riadok.quantity) * cislo(riadok.unit_price)).toFixed(2);
  const celkom = +(zaklad * (1 + riadok.vat_rate / 100)).toFixed(2);
  const [popisOtvoreny, setPopisOtvoreny] = useState(false);

  return (
    <div className="rounded-app border border-app-ramik bg-app-karta p-3.5 shadow-app">
      <div className="flex items-start gap-2">
        <input
          value={riadok.name}
          onChange={(e) => onZmen({ name: e.target.value })}
          placeholder={t("nf.nazovPolozky")}
          className="min-w-0 flex-1 rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
        />
        {!jediny && (
          <button
            onClick={onZmaz}
            aria-label={t("nf.odstranitPolozku")}
            className="mt-0.5 rounded-app-sm p-2.5 text-app-text-2 active:bg-app-pozadie"
          >
            <Trash2 className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      {riadok.popis !== undefined && (riadok.popis !== "" || popisOtvoreny) ? (
        <textarea
          value={riadok.popis}
          onChange={(e) => onZmen({ popis: e.target.value })}
          onBlur={() => !riadok.popis?.trim() && setPopisOtvoreny(false)}
          autoFocus={popisOtvoreny && !riadok.popis}
          rows={Math.min(5, Math.max(2, (riadok.popis ?? "").split("\n").length))}
          maxLength={2000}
          aria-label={t("nf.poznamkaPolozky")}
          placeholder={t("nf.poznamkaPolozkyPopis")}
          className="mt-2 w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2 text-[15px]"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            if (riadok.popis === undefined) onZmen({ popis: "" });
            setPopisOtvoreny(true);
          }}
          className="mt-1.5 text-[14px] text-app-zelena"
        >
          + {t("nf.poznamkaPolozky")}
        </button>
      )}

      <div className={`mt-2 grid gap-2 ${platca ? "grid-cols-3" : "grid-cols-2"}`}>
        <label className="block">
          <span className="mb-1 block text-[12px] text-app-text-2">{t("nf.mnozstvo")}</span>
          <input
            value={riadok.quantity}
            onChange={(e) => onZmen({ quantity: e.target.value })}
            inputMode="decimal"
            className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-2.5 py-2 text-[16px] tabular-nums"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] text-app-text-2">
            {platca ? t("nf.cenaBezDph") : t("nf.cena")}
          </span>
          {/*
            Klávesnica „decimal“ na iPhone nemá mínus — záporná položka
            (zľava, vrátenie obalu) sa preto otočí tlačidlom ±.
          */}
          <span className="relative block">
            <input
              value={riadok.unit_price}
              onChange={(e) => onZmen({ unit_price: e.target.value })}
              inputMode="decimal"
              placeholder="0,00"
              className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie py-2 pl-2.5 pr-9 text-[16px] tabular-nums"
            />
            <button
              type="button"
              onClick={() => {
                const v = String(riadok.unit_price ?? "").trim();
                onZmen({ unit_price: v.startsWith("-") ? v.slice(1) : `-${v}` });
              }}
              aria-label={t("nf.znamienko")}
              title={t("nf.znamienko")}
              className="absolute inset-y-0 right-0 w-9 rounded-r-app-sm text-[15px] font-semibold text-app-text-2 active:bg-app-ramik"
            >
              ±
            </button>
          </span>
        </label>
        {platca && (
          <label className="block">
            <span className="mb-1 block text-[12px] text-app-text-2">{t("nf.dph")}</span>
            <select
              value={riadok.vat_rate}
              onChange={(e) => onZmen({ vat_rate: Number(e.target.value) })}
              className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-2 py-2.5 text-[16px]"
            >
              {zoradSadzby(sadzbyKrajiny(krajina)).map((r) => (
                <option key={r} value={r}>
                  {r} %
                </option>
              ))}
              {/* Oprava staršieho dokladu či faktúra zo starej zálohy potrebuje sadzbu, ktorá vtedy platila. */}
              {historickeSadzby(krajina).length > 0 && (
                <optgroup label={t("nf.starsieSadzby")}>
                  {historickeSadzby(krajina).map((h) => (
                    <option key={h.sadzba} value={h.sadzba}>
                      {t("nf.sadzbaDo", { sadzba: h.sadzba, rok: h.doRoku })}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        )}
      </div>

      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-[12px] text-app-text-2">
          {riadok.dovod ? riadok.dovod : `${riadok.unit || "ks"}`}
        </span>
        <span className="text-[15px] font-semibold tabular-nums">{suma(celkom, mena, loc)}</span>
      </div>
    </div>
  );
}

function VyberProduktu({
  produkty,
  mena,
  onZavri,
  onVyber,
}: {
  produkty: Produkt[];
  mena: string;
  onZavri: () => void;
  onVyber: (p: Produkt) => void;
}) {
  const { t, locale: loc } = usePreklad();
  const [q, setQ] = useState("");
  useZatvorNaEscape(onZavri);
  const najdene = useMemo(() => {
    // Hľadá sa bez ohľadu na diakritiku („c“ nájde aj „č“)
    const s = normalizuj(q);
    return s ? produkty.filter((p) => normalizuj(p.name).includes(s)) : produkty;
  }, [produkty, q]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40" onClick={onZavri}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("nf.cennik")}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80dvh] overflow-hidden rounded-t-3xl bg-app-karta"
        style={{ paddingBottom: "var(--safe-bottom)" }}
      >
        <div className="flex items-center gap-2 border-b border-app-ramik px-4 py-3">
          <h2 className="flex-1 text-[16px] font-semibold">{t("nf.cennik")}</h2>
          <button
            onClick={onZavri}
            aria-label={t("nf.zavriet")}
            className="rounded-full p-2 active:bg-app-pozadie"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-4 py-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("nf.hladatPolozku")}
            className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
          />
        </div>
        <div className="max-h-[52dvh] overflow-y-auto pb-2">
          {najdene.map((p) => (
            <button
              key={p.id}
              onClick={() => onVyber(p)}
              className="flex w-full items-center gap-3 border-t border-app-ramik px-4 py-3 text-left active:bg-app-pozadie"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">{p.name}</span>
                <span className="block text-[12px] text-app-text-2">
                  {p.unit || "ks"} · {p.vat_rate} % DPH
                </span>
              </span>
              <span className="shrink-0 text-[15px] font-medium tabular-nums">
                {suma(Number(p.unit_price), mena, loc)}
              </span>
            </button>
          ))}
          {najdene.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-app-text-2">{t("nf.nicSaNenaslo")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Krok 3: súhrn ------------------------- */

function KrokSuhrn({
  uprava,
  odberatel,
  mena,
  platca,
  sucty,
  pocetPoloziek,
  vystavenie,
  setVystavenie,
  splatnost,
  setSplatnost,
  uhrada,
  setUhrada,
  poznamka,
  setPoznamka,
  poznamkaNad,
  setPoznamkaNad,
  druh,
  firmaId,
  zaloha,
  setZaloha,
  maIban,
  menaFirmy,
  setMena,
  cennikVInejMene: cenyCennikaVInejMene = false,
  onSpat,
  onUloz,
  onZmenOdberatela,
  povodnyOdberatel,
  upozornenia = [],
  rezimBezDph = null,
}: {
  /** Návrh faktúry bez DPH podľa odberateľa (EÚ s IČ DPH, mimo EÚ). */
  rezimBezDph?: {
    navrh: NavrhRezimu;
    zapnute: boolean;
    setZapnute: (v: boolean) => void;
    plnenie: "sluzba" | "tovar";
    setPlnenie: (v: "sluzba" | "tovar") => void;
  } | null;
  onZmenOdberatela?: () => void;
  povodnyOdberatel?: string | null;
  upozornenia?: ReturnType<typeof kodyUpozorneni>;
  odberatel: Odberatel;
  mena: string;
  platca: boolean;
  sucty: { zaklad: number; dph: number; spolu: number };
  pocetPoloziek: number;
  vystavenie: string;
  setVystavenie: (v: string) => void;
  splatnost: string;
  setSplatnost: (v: string) => void;
  uhrada: "bank_transfer" | "cash" | "card";
  setUhrada: (v: "bank_transfer" | "cash" | "card") => void;
  poznamka: string;
  setPoznamka: (v: string) => void;
  poznamkaNad: string;
  setPoznamkaNad: (v: string) => void;
  druh: "regular" | "proforma";
  firmaId: string;
  zaloha: { id: string; invoice_number: string; total: number } | null;
  setZaloha: (v: { id: string; invoice_number: string; total: number } | null) => void;
  maIban: boolean;
  menaFirmy: string;
  /** Výber meny — len pri vystavení; oprava menu faktúry nemení. */
  setMena?: (v: string) => void;
  /** Položky z cenníka (v mene firmy) na faktúre v inej mene. */
  cennikVInejMene?: boolean;
  onSpat: () => void;
  onUloz: () => void;
  uprava?: { invoice_number: string };
}) {
  const { t, locale: loc, mnozne } = usePreklad();
  // „Rechnungskorrektur“ len pre firmu z Nemecka, inak „Gutschrift“ (dobropis-de.ts).
  const krajinaFirmy = useKrajinaDane();
  const dni = Math.round(
    (new Date(`${splatnost}T00:00:00`).getTime() - new Date(`${vystavenie}T00:00:00`).getTime()) /
      86400000,
  );

  return (
    <MobilObrazovka
      title={druh === "proforma" ? t("nf.skontrolujteZalohovu") : t("nf.skontrolujte")}
      subtitle={
        uprava ? t("nf.fakturaCislo", { cislo: uprava.invoice_number }) : t("nf.krok", { n: 3 })
      }
      onBack={onSpat}
      footer={
        <HlavneTlacidlo onClick={onUloz} disabled={!poznamkaNad.trim()}>
          {uprava
            ? t("nf.ulozitZmeny")
            : druh === "proforma"
              ? t("nf.vystavitZalohovu")
              : t("nf.vystavit")}
        </HlavneTlacidlo>
      }
    >
      <div className="space-y-4">
        {upozornenia.length > 0 && (
          <ul className="space-y-1 rounded-app border border-amber-300/60 bg-amber-50 px-3 py-2 text-[13px] leading-snug text-amber-900">
            {upozornenia.map((u) => (
              <li key={u.kod}>
                {u.kod === "efaktura"
                  ? pomenovanieDobropisu(t("nf.upozornenieEfaktura"), krajinaFirmy)
                  : u.kod === "pdf"
                    ? t("nf.upozorneniePdf")
                    : u.kod === "krajina"
                      ? t("nf.upozornenieKrajina", { z: u.z, na: u.na })
                      : t("nf.upozorneniePrenesenie")}
              </li>
            ))}
          </ul>
        )}
        {rezimBezDph && (
          <div
            role="note"
            className="space-y-2 rounded-app border border-app-ramik bg-app-karta p-3 text-[13px] leading-snug"
          >
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={rezimBezDph.zapnute}
                onChange={(e) => rezimBezDph.setZapnute(e.target.checked)}
                className="mt-0.5 h-5 w-5"
              />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {rezimBezDph.navrh.druh === "eu_b2b" ? t("nf.bezDphEu") : t("nf.bezDphMimoEu")}
                </span>
                <span className="block text-app-text-2">
                  {rezimBezDph.navrh.druh === "eu_b2b"
                    ? t("nf.bezDphEuPopis", { ic: rezimBezDph.navrh.icDph })
                    : t("nf.bezDphMimoEuPopis", {
                        krajina: "krajina" in rezimBezDph.navrh ? rezimBezDph.navrh.krajina : "",
                      })}
                </span>
              </span>
            </label>
            {rezimBezDph.zapnute && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["sluzba", t("nf.plnenieSluzba")],
                    ["tovar", t("nf.plnenieTovar")],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => rezimBezDph.setPlnenie(id)}
                    className={`rounded-app-sm border py-2 text-[14px] ${
                      rezimBezDph.plnenie === id
                        ? "border-app-zelena bg-app-zelena-jemna font-semibold text-app-zelena"
                        : "border-app-ramik bg-app-pozadie"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="rounded-app border border-app-ramik bg-app-karta p-4 shadow-app">
          <div className="text-[32px] font-semibold leading-none tabular-nums">
            {suma(sucty.spolu, mena, loc)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 text-[14px] text-app-text-2">
            <span>
              {odberatel.name} · {pocetPoloziek}{" "}
              {mnozne(pocetPoloziek, {
                one: t("spolocne.polozka1"),
                few: t("spolocne.polozka2"),
                other: t("spolocne.polozka5"),
              })}
            </span>
            {onZmenOdberatela && (
              <button
                type="button"
                onClick={onZmenOdberatela}
                className="font-medium text-app-zelena active:opacity-70"
              >
                {t("nf.zmenitOdberatela")}
              </button>
            )}
          </div>
          {povodnyOdberatel && (
            <div className="mt-1 text-[12px] text-app-text-2">
              {t("nf.odberatelZmeneny", { meno: povodnyOdberatel })}
            </div>
          )}
          {platca && (
            <div className="mt-1 text-[12px] text-app-text-2">
              {t("nf.zakladDph", {
                zaklad: suma(sucty.zaklad, mena, loc),
                dph: suma(sucty.dph, mena, loc),
              })}
            </div>
          )}
          {zaloha && (
            /* Celková suma ostáva, mení sa len to, čo má zákazník doplatiť. */
            <div className="mt-2 border-t border-app-ramik pt-2 text-[13px]">
              <div className="flex justify-between text-app-text-2">
                <span>{t("nf.zuctovanaZaloha", { cislo: zaloha.invoice_number })}</span>
                <span>− {suma(zaloha.total, mena, loc)}</span>
              </div>
              <div className="mt-1 flex justify-between font-semibold">
                <span>{t("nf.naUhradu")}</span>
                <span>{suma(+(sucty.spolu - zaloha.total).toFixed(2), mena, loc)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-app-text-2">
              {t("nf.vystavenie")}
            </span>
            <input
              type="date"
              value={vystavenie}
              onChange={(e) => setVystavenie(e.target.value)}
              className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-app-text-2">
              {t("nf.splatnost")}
            </span>
            <input
              type="date"
              value={splatnost}
              onChange={(e) => setSplatnost(e.target.value)}
              className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
            />
          </label>
        </div>

        {/* Splatnosť sa nastavuje takmer vždy na okrúhly počet dní. */}
        <div className="flex gap-2">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setSplatnost(oDni(vystavenie, d))}
              className={`flex-1 rounded-app-sm border py-2.5 text-[14px] ${
                dni === d
                  ? "border-app-zelena bg-app-zelena-jemna font-semibold text-app-zelena"
                  : "border-app-ramik bg-app-karta"
              }`}
            >
              {t("nf.dni", { d })}
            </button>
          ))}
        </div>

        <div>
          <div className="mb-2 text-sm font-medium">{t("nf.sposobUhrady")}</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["bank_transfer", t("pd.prevodom")],
                ["cash", t("nf.hotovost")],
                ["card", t("pd.kartou")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setUhrada(id)}
                className={`rounded-app border py-3 text-[14px] transition active:scale-[0.98] ${
                  uhrada === id
                    ? "border-app-zelena bg-app-zelena-jemna font-semibold text-app-zelena"
                    : "border-app-ramik bg-app-karta"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {uhrada === "bank_transfer" && !maIban && (
            <p className="mt-1.5 text-xs text-app-chyba">{t("nf.bezIbanu")}</p>
          )}
        </div>

        {setMena && (
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-app-text-2">
              {t("nf.mena")}
            </span>
            <select
              value={mena}
              onChange={(e) => setMena(e.target.value)}
              className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
            >
              {menyNaVyber(menaFirmy).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            {cenyCennikaVInejMene && (
              <p className="mt-1.5 text-xs leading-snug text-amber-800">
                {t("nf.menaCennik", { menaFirmy, mena })}
              </p>
            )}
          </label>
        )}

        {druh === "regular" && !uprava && (
          <VyberZalohy
            firmaId={firmaId}
            odberatelId={odberatel.id}
            mena={mena}
            menaFirmy={menaFirmy}
            zaloha={zaloha}
            setZaloha={setZaloha}
          />
        )}

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-app-text-2">
            {t("nf.poznamkaNad")} *
          </span>
          <textarea
            value={poznamkaNad}
            onChange={(e) => setPoznamkaNad(e.target.value)}
            rows={2}
            placeholder={t("nf.priklad")}
            className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-app-text-2">
            {t("nf.poznamkaPod")}
          </span>
          <textarea
            value={poznamka}
            onChange={(e) => setPoznamka(e.target.value)}
            rows={2}
            className="w-full rounded-app-sm border border-app-ramik bg-app-pozadie px-3 py-2.5 text-[16px]"
          />
        </label>
        {/* Preddefinované poznámky firmy (Nastavenia na webe) — vložia sa na nový riadok. */}
        <VyberPoznamky
          firmaId={firmaId}
          agenda="faktura"
          onVyber={(text) => setPoznamka(vlozDoPoznamky(poznamka, text))}
        />
      </div>
    </MobilObrazovka>
  );
}

/* ------------------------- Zúčtovanie zálohy ------------------------- */

/**
 * Výber zálohovej faktúry, ktorá sa od tejto odpočíta.
 *
 * Ponúkajú sa len zálohové faktúry toho istého odberateľa, ktoré ešte neboli
 * zúčtované na inej faktúre — inak by sa tá istá záloha odpočítala dvakrát.
 * Číta sa cez `supabase`, teda pod RLS; server si to isté overuje znova.
 */
function VyberZalohy({
  firmaId,
  odberatelId,
  mena,
  menaFirmy,
  zaloha,
  setZaloha,
}: {
  firmaId: string;
  odberatelId: string;
  mena: string;
  menaFirmy: string;
  zaloha: ZalohaFaktury | null;
  setZaloha: (v: ZalohaFaktury | null) => void;
}) {
  const { t, locale: loc } = usePreklad();
  const [zoznam, setZoznam] = useState<
    { id: string; invoice_number: string; total: number; issue_date: string }[] | null
  >(null);
  const [otvorene, setOtvorene] = useState(false);

  useEffect(() => {
    let zrusene = false;
    (async () => {
      const [{ data: zalohy }, { data: uzPouzite }] = await Promise.all([
        supabase
          .from("invoices")
          .select("id, invoice_number, total, issue_date, currency")
          .eq("company_id", firmaId)
          .eq("customer_id", odberatelId)
          .eq("type", "proforma")
          .is("deleted_at", null)
          .order("issue_date", { ascending: false })
          .limit(20),
        /*
          Zúčtované zálohy sú v `invoice_advances` — faktúra si ich môže
          odpočítať viac a starý stĺpec by druhú a ďalšiu zamlčal, takže by
          sa v telefóne ponúkla znovu.
        */
        supabase.from("invoice_advances").select("advance_invoice_id").eq("company_id", firmaId),
      ]);
      if (zrusene) return;
      const pouzite = new Set(
        ((uzPouzite as any[]) ?? []).map((r) => r.advance_invoice_id as string),
      );
      setZoznam(
        ((zalohy as any[]) ?? [])
          // Odpočítať sa dá len záloha v mene faktúry (ako na webe).
          .filter((z) => !pouzite.has(z.id) && zalohaVMeneFaktury(z.currency, mena, menaFirmy))
          .map((z) => ({
            id: z.id,
            invoice_number: z.invoice_number,
            total: Number(z.total),
            issue_date: z.issue_date,
          })),
      );
    })();
    return () => {
      zrusene = true;
    };
  }, [firmaId, odberatelId, mena, menaFirmy]);

  if (zaloha) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-app border border-app-ramik bg-app-karta p-4">
        <div className="min-w-0">
          <div className="text-[14px] font-medium">
            {t("nf.zalohaCislo", { cislo: zaloha.invoice_number })}
          </div>
          <div className="text-[13px] text-app-text-2">
            {t("nf.odpocitaSa", { suma: suma(zaloha.total, mena, loc) })}
          </div>
        </div>
        <button
          onClick={() => setZaloha(null)}
          className="shrink-0 rounded-app-sm border border-app-ramik px-3 py-2 text-[13px]"
        >
          {t("nf.zrusit")}
        </button>
      </div>
    );
  }

  if (!otvorene) {
    /*
      Tlačidlo je tu vždy, aj keď odberateľ zálohu nemá. Keď sa skrývalo,
      človek nemal ako zistiť, že sa to v appke vôbec dá — hľadal funkciu,
      ktorá tam bola, len neviditeľná.
    */
    return (
      <button
        onClick={() => setOtvorene(true)}
        className="w-full rounded-app border border-dashed border-app-zelena/40 bg-app-zelena-jemna px-4 py-3 text-[14px] font-medium text-app-zelena active:bg-app-zelena-jemna"
      >
        {t("nf.pridatZalohovu")}
      </button>
    );
  }

  if (zoznam && zoznam.length === 0) {
    return (
      <div className="rounded-app border border-app-ramik bg-app-karta p-4">
        <div className="text-[14px] font-medium">{t("nf.ziadnaZaloha")}</div>
        <p className="mt-1 text-[13px] leading-snug text-app-text-2">
          {t("nf.ziadnaZalohaPopis", { zalohova: t("nf.zalohova") })}
        </p>
        <button
          onClick={() => setOtvorene(false)}
          className="mt-3 w-full rounded-app-sm border border-app-ramik px-3 py-2 text-[13px]"
        >
          {t("nf.zavriet")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-app border border-app-ramik bg-app-karta p-3">
      <div className="px-1 text-[13px] text-app-text-2">
        {zoznam === null ? t("nf.hladamZalohy") : t("nf.zalohy")}
      </div>
      {(zoznam ?? []).map((z) => (
        <button
          key={z.id}
          onClick={() => {
            setZaloha({ id: z.id, invoice_number: z.invoice_number, total: z.total });
            setOtvorene(false);
          }}
          className="flex w-full items-center justify-between gap-3 rounded-app-sm border border-app-ramik px-3 py-2.5 text-left active:bg-app-pozadie"
        >
          <span className="min-w-0">
            <span className="block text-[14px] font-medium">{z.invoice_number}</span>
            <span className="block text-[12px] text-app-text-2">{datumSk(z.issue_date)}</span>
          </span>
          <span className="shrink-0 text-[14px] tabular-nums">{suma(z.total, mena, loc)}</span>
        </button>
      ))}
      <button
        onClick={() => setOtvorene(false)}
        className="w-full py-2 text-center text-[13px] text-app-text-2"
      >
        {t("nf.zavriet")}
      </button>
    </div>
  );
}

/* ------------------------- Hotovo ------------------------- */

/**
 * Faktúra vystavená bez signálu.
 *
 * Dva veľmi rôzne konce, a človek musí na prvý pohľad vidieť, ktorý má:
 * s rezervovaným číslom je doklad hotový a číslo sa dá odovzdať na mieste,
 * bez neho je to zatiaľ len odložený zápis. Zamlčať ten rozdiel by znamenalo,
 * že niekto nadiktuje zákazníkovi číslo, ktoré ešte neexistuje.
 */
function Odlozena({
  faktura,
  mena,
  onHotovo,
}: {
  faktura: OdlozenaFaktura;
  mena: string;
  onHotovo: () => void;
}) {
  const { t, locale: loc } = usePreklad();
  return (
    <MobilObrazovka title={t("nf.bezPripojeniaNadpis")}>
      <div className="space-y-4 pt-2 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-app-pozadie">
          <CloudOff className="h-8 w-8 text-app-text-2" />
        </div>

        {faktura.cislo ? (
          <>
            <div>
              <p className="text-[13px] text-app-text-2">{t("nf.maCislo")}</p>
              <p className="mt-1 text-[30px] font-semibold leading-none tabular-nums">
                {faktura.cislo}
              </p>
            </div>
            <p className="text-[14px] leading-snug text-app-text-2">{t("nf.cisloJeVase")}</p>
          </>
        ) : (
          <>
            <p className="text-[17px] font-semibold">{t("nf.odlozena")}</p>
            <p className="text-[14px] leading-snug text-app-text-2">{t("nf.odlozenaPopis")}</p>
          </>
        )}

        <div className="rounded-app border border-app-ramik bg-app-karta p-4 text-left">
          <div className="flex items-baseline justify-between">
            <span className="text-[14px] text-app-text-2">{t("nf.odberatel")}</span>
            <span className="text-[15px] font-medium">{faktura.odberatel}</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-[14px] text-app-text-2">{t("nf.spolu")}</span>
            <span className="text-[17px] font-semibold tabular-nums">
              {suma(faktura.spolu, mena, loc)}
            </span>
          </div>
        </div>
      </div>

      <div className="pt-6">
        <HlavneTlacidlo onClick={onHotovo}>{t("nf.hotovo")}</HlavneTlacidlo>
      </div>
    </MobilObrazovka>
  );
}

function Vystavena({
  faktura,
  firmaId,
  druh,
  onHotovo,
}: {
  firmaId: string;
  /** Zálohová sa eFaktúrou neposiela — tlačidlo povie prečo. */
  druh: "regular" | "proforma";
  faktura: {
    id: string;
    invoice_number: string;
    total: number;
    currency: string;
    customer_email: string | null;
  };
  onHotovo: () => void;
}) {
  const { t, locale: loc } = usePreklad();
  const pdfFn = useOperacia("faktura-pdf");
  const mailFn = useOperacia("faktura-email");
  const overDatum = useDatumPredOdoslanim();
  const [busy, setBusy] = useState<"pdf" | "mail" | "zdielam" | null>(null);
  const [odoslane, setOdoslane] = useState(false);
  /* Po skončení predplatného faktúra vznikne, ale odoslať ani zdieľať sa nedá (PDF prezrieť áno). */
  const vystup = useVystupAppky(firmaId);
  /** Iná e-mailová šablóna než tá, ktorú by server vybral sám. */
  const [sablona, setSablona] = useState<VybranaSablona>(null);

  async function otvorPdf() {
    setBusy("pdf");
    try {
      await otvorPdfFaktury(() => pdfFn({ data: { invoiceId: faktura.id } }) as any);
    } catch (e: any) {
      toast.error(e?.message ?? t("nf.chybaPdf"));
    } finally {
      setBusy(null);
    }
  }

  async function zdielaj() {
    if (!vystup.over()) return;
    setBusy("zdielam");
    try {
      await zdielajPdfFaktury(
        () => pdfFn({ data: { invoiceId: faktura.id } }) as any,
        faktura.invoice_number,
        `${t("nf.fakturaCislo", { cislo: faktura.invoice_number })} — ${suma(faktura.total, faktura.currency, loc)}.`,
      );
    } catch (e: any) {
      toast.error(e?.message ?? t("nf.chybaZdielania"));
    } finally {
      setBusy(null);
    }
  }

  async function posli() {
    if (!faktura.customer_email) return;
    if (!vystup.over()) return;
    // Faktúra vystavená so starším dátumom — pred odoslaním ho treba zmeniť na dnes.
    const datumOk = await overDatum(faktura.id);
    if (!datumOk) return;
    setBusy("mail");
    try {
      await mailFn({
        data: udajeMailuFaktury({
          faktura: { ...faktura, customer_email: faktura.customer_email },
          potvrdenyStaryDatum: datumOk.potvrdenyStaryDatum,
          sablona,
        }),
      });
      setOdoslane(true);
      toast.success(t("nf.odoslaneNa", { email: faktura.customer_email ?? "" }));
    } catch (e: any) {
      toast.error(vystup.chyba(e, "Odoslanie zlyhalo."));
    } finally {
      setBusy(null);
    }
  }

  if (busy === "mail") return <Pracujem text={t("nf.odosielam")} />;
  if (busy === "pdf" || busy === "zdielam") return <Pracujem text={t("nf.pripravujemPdf")} />;

  return (
    <MobilObrazovka
      title={t("nf.vystavena")}
      footer={<HlavneTlacidlo onClick={onHotovo}>{t("nf.hotovo")}</HlavneTlacidlo>}
    >
      <div className="space-y-4">
        <div className="grid place-items-center rounded-app border border-app-ramik bg-app-karta px-4 py-8 text-center shadow-app">
          <CheckCircle2 className="mb-3 h-12 w-12 text-app-zelena" />
          <div className="text-[15px] text-app-text-2">{faktura.invoice_number}</div>
          <div className="mt-1 text-[32px] font-semibold leading-none tabular-nums">
            {suma(faktura.total, faktura.currency, loc)}
          </div>
        </div>

        <div className="space-y-2">
          {vystup.dovod && <PoznamkaVystupu text={vystup.dovod} />}
          {faktura.customer_email && (
            <VelkeTlacidlo
              icon={odoslane ? Check : Mail}
              label={odoslane ? t("nf.odoslane") : t("nf.poslatEmailom")}
              hint={faktura.customer_email}
              variant={odoslane || !vystup.povoleny ? "default" : "primary"}
              disabled={odoslane || !vystup.povoleny}
              onClick={posli}
            />
          )}
          {faktura.customer_email && !odoslane && vystup.povoleny && (
            <SablonaMailu fakturaId={faktura.id} onZmena={setSablona} />
          )}
          {/* eFaktúra vedľa e-mailu — rovnaké podmienky a kontrola ako na webe. */}
          <OdoslanieEfaktury
            firmaId={firmaId}
            faktura={{
              id: faktura.id,
              invoice_number: faktura.invoice_number,
              status: "issued",
              type: druh,
            }}
          />
          <VelkeTlacidlo
            icon={Share2}
            label={t("nf.zdielat")}
            hint={t("nf.zdielatPopis")}
            disabled={!vystup.povoleny}
            onClick={zdielaj}
          />
          <VelkeTlacidlo
            icon={ExternalLink}
            label={t("nf.otvoritPdf")}
            hint={t("nf.naPrezretie")}
            onClick={otvorPdf}
          />
        </div>

        {!faktura.customer_email && <p className="text-xs text-app-text-2">{t("nf.bezEmailu")}</p>}
      </div>
    </MobilObrazovka>
  );
}
