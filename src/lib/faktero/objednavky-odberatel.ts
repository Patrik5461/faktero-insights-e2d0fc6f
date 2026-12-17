/**
 * Prijaté objednávky od odberateľov (v POHODE Objednávky → Prijaté objednávky).
 * Čistá logika, aby sa dala otestovať bez databázy.
 *
 * Objednávka dopĺňa reťaz **ponuka → objednávka → faktúra**. Ponuka je návrh,
 * ktorý odberateľ ešte neprijal; objednávka je záväzok, ktorý sa vybavuje —
 * postupne, po častiach, viacerými faktúrami.
 *
 * Stav sa **nenastavuje ručne** — počíta sa z toho, koľko je vyfakturované.
 * Ručne nastavený stav by sa skôr či neskôr rozišiel s tým, čo je naozaj
 * vybavené. Rovnaké pravidlo drží aj objednávky u dodávateľov
 * (`objednavky-dodavatel.ts`); nezhoda medzi tými dvoma by pri hľadaní chyby
 * stála hodiny.
 */

export type StavPrijatejObjednavky =
  "draft" | "confirmed" | "partially_invoiced" | "completed" | "cancelled";

export const STAV_POPIS: Record<StavPrijatejObjednavky, string> = {
  draft: "Rozpracovaná",
  confirmed: "Potvrdená",
  partially_invoiced: "Čiastočne vybavená",
  completed: "Vybavená",
  cancelled: "Zrušená",
};

export type PolozkaObjednavky = {
  quantity?: unknown;
  /** Koľko z položky už išlo na faktúru. */
  invoiced_quantity?: unknown;
  unit_price?: unknown;
  vat_rate?: unknown;
};

export function cislo(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

/** Množstvá sa zadávajú aj v metroch a kilogramoch — štyri desatinné miesta. */
export function m4(x: number): number {
  return Math.round((x + Number.EPSILON) * 10_000) / 10_000;
}

export function centy(x: number): number {
  return Math.round((cislo(x) + Number.EPSILON) * 100) / 100;
}

/**
 * Koľko z položky ešte treba vyfakturovať. Nikdy záporné — ak sa vyfakturovalo
 * viac, než bolo objednané, nie je to dlh objednávky.
 */
export function zostavaVybavit(p: PolozkaObjednavky): number {
  return m4(Math.max(0, cislo(p.quantity) - cislo(p.invoiced_quantity)));
}

/**
 * Stav podľa toho, čo je naozaj vyfakturované. Zrušenú ani rozpracovanú
 * objednávku faktúra nepreklopí — kým odberateľ objednávku nepotvrdil, nie je
 * čo vybavovať.
 */
export function stavPodlaVybavenia(
  polozky: PolozkaObjednavky[],
  aktualny: StavPrijatejObjednavky,
): StavPrijatejObjednavky {
  if (aktualny === "cancelled" || aktualny === "draft") return aktualny;
  if (polozky.length === 0) return aktualny;

  const vybaveneSpolu = polozky.reduce((s, p) => s + cislo(p.invoiced_quantity), 0);
  const nieceChyba = polozky.some((p) => zostavaVybavit(p) > 0);

  if (!nieceChyba) return "completed";
  if (vybaveneSpolu > 0) return "partially_invoiced";
  return "confirmed";
}

/** Objednávka je v hre, kým nie je vybavená alebo zrušená. */
export function jeOtvorena(stav: StavPrijatejObjednavky): boolean {
  return stav !== "completed" && stav !== "cancelled";
}

/**
 * Zmazať sa dá rozpracovaná a zrušená objednávka. Potvrdená je záväzok voči
 * odberateľovi — tá sa najprv ruší, aby po nej ostala stopa. Keď je raz
 * zrušená, je to len riadok v zozname a človek ho musí vedieť upratať;
 * na to, či z nej predsa len nevisí faktúra, dozerá server.
 */
export function saDaZmazat(stav: StavPrijatejObjednavky): boolean {
  return stav === "draft" || stav === "cancelled";
}

/** Rezervovať sklad má zmysel len na potvrdenú a ešte nevybavenú objednávku. */
export function maRezervovat(stav: StavPrijatejObjednavky): boolean {
  return stav === "confirmed" || stav === "partially_invoiced";
}

export type Sucty = {
  subtotal: number;
  vat_total: number;
  total: number;
  /** Hodnota toho, čo ešte nie je vyfakturované — bez DPH. */
  zostava: number;
  /**
   * To isté s DPH — porovnáva sa s `total` (s DPH). Predtým stálo vedľa seba
   * „Hodnota“ s DPH a „nevyfakturované“ bez DPH, takže neboli porovnateľné (D-03).
   */
  zostava_s_dph: number;
};

export function suctyObjednavky(polozky: PolozkaObjednavky[]): Sucty {
  let subtotal = 0;
  let vat = 0;
  let zostava = 0;
  let zostavaDph = 0;
  for (const p of polozky ?? []) {
    const mnozstvo = cislo(p.quantity);
    const cena = cislo(p.unit_price);
    const zaklad = centy(mnozstvo * cena);
    subtotal += zaklad;
    vat += centy((zaklad * cislo(p.vat_rate)) / 100);
    const zost = centy(zostavaVybavit(p) * cena);
    zostava += zost;
    zostavaDph += centy((zost * cislo(p.vat_rate)) / 100);
  }
  subtotal = centy(subtotal);
  vat = centy(vat);
  return {
    subtotal,
    vat_total: vat,
    total: centy(subtotal + vat),
    zostava: centy(zostava),
    zostava_s_dph: centy(zostava + zostavaDph),
  };
}

/**
 * Položky objednávky z ponuky so zľavami. Objednávka zľavy nepozná (nemá na ne
 * stĺpce), preto sa premietnu do jednotkovej ceny: najprv zľava riadku, potom
 * pomerný podiel zľavy na celú ponuku (rovnaký koeficient pre všetky riadky,
 * takže pomer medzi sadzbami DPH ostane). Predtým sa zľavy pri prevode
 * stratili a objednávka bola drahšia než prijatá ponuka (D-05).
 */
export function polozkyZPonuky<
  T extends { quantity?: unknown; unit_price?: unknown; discount_percent?: unknown },
>(polozky: T[], zlavaDokladu: unknown): (T & { unit_price: number })[] {
  const zaklady = polozky.map((p) => {
    const z = 1 - Math.min(Math.max(cislo(p.discount_percent), 0), 100) / 100;
    return { p, cena: cislo(p.unit_price) * z };
  });
  const zakladSpolu = zaklady.reduce((s, x) => s + cislo(x.p.quantity) * x.cena, 0);
  const zlava = Math.max(0, cislo(zlavaDokladu));
  const k = zakladSpolu > 0 && zlava > 0 ? Math.max(0, (zakladSpolu - zlava) / zakladSpolu) : 1;
  // Päť desatinných miest ako `riadkySoZlavou` — centy by pri väčšom množstve
  // posunuli súčet objednávky od ponuky.
  return zaklady.map(({ p, cena }) => ({ ...p, unit_price: Math.round(cena * k * 1e5) / 1e5 }));
}

/**
 * Položky pre faktúru z objednávky — len to, čo ešte zostáva vybaviť. Položka
 * vybavená celá sa na faktúru nedostane, inak by sa odberateľovi fakturovalo
 * druhýkrát to isté.
 */
export function polozkyNaFakturu<T extends PolozkaObjednavky>(
  polozky: T[],
): (T & { quantity: number })[] {
  return (polozky ?? [])
    .map((p) => ({ ...p, quantity: zostavaVybavit(p) }))
    .filter((p) => p.quantity > 0);
}

/**
 * O koľko sa po vystavení faktúry posunie vybavenie položky. Fakturovať sa dá
 * aj menej, než zostávalo; viac než zostáva sa nezapočíta, aby stav objednávky
 * neprepadol cez sto percent.
 */
export function novoVybavene(p: PolozkaObjednavky, fakturovane: unknown): number {
  const zostatok = zostavaVybavit(p);
  const f = Math.max(0, cislo(fakturovane));
  return m4(cislo(p.invoiced_quantity) + Math.min(f, zostatok));
}

/** Koľko percent objednávky je vybavených — na ukazovateľ v zozname. */
export function percentoVybavenia(polozky: PolozkaObjednavky[]): number {
  const objednane = (polozky ?? []).reduce((s, p) => s + cislo(p.quantity), 0);
  if (objednane <= 0) return 0;
  const vybavene = (polozky ?? []).reduce(
    (s, p) => s + Math.min(cislo(p.invoiced_quantity), cislo(p.quantity)),
    0,
  );
  return Math.round((vybavene / objednane) * 100);
}

/**
 * Objednávka je po termíne, keď má požadovaný dátum dodania v minulosti a ešte
 * nie je vybavená. Porovnáva sa reťazcami v tvare RRRR-MM-DD — `new Date()` by
 * na prelome dňa posunul termín o deň.
 */
export function jePoTermine(
  requested_date: string | null | undefined,
  stav: StavPrijatejObjednavky,
  dnes: string,
): boolean {
  if (!requested_date || !dnes) return false;
  if (!jeOtvorena(stav) || stav === "draft") return false;
  return requested_date < dnes;
}

/* ------------------------------------------------------------------------- */
/* Skladová karta položky, úprava položiek a zálohová faktúra (2026-12-17)   */
/* ------------------------------------------------------------------------- */

export type SkladovaKarta = {
  id: string;
  product_id: string | null;
  archived_at?: string | null;
  created_at?: string | null;
};

/**
 * Skladová karta ku každému produktu — rovnako ako faktúra pri výbere z
 * katalógu (`stock_items.product_id`). Bez nej faktúra z objednávky tovar zo
 * skladu nevydá (`trg_invoice_stock_sync` vydáva len riadky so
 * `stock_item_id`). Prednosť má nearchivovaná, potom najstaršia karta.
 */
export function kartyPodlaProduktu(karty: SkladovaKarta[]): Map<string, string> {
  const zoradene = [...(karty ?? [])]
    .filter((k) => k.product_id)
    .sort((a, b) => {
      const aa = a.archived_at ? 1 : 0;
      const bb = b.archived_at ? 1 : 0;
      if (aa !== bb) return aa - bb;
      return String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) || a.id.localeCompare(b.id);
    });
  const m = new Map<string, string>();
  for (const k of zoradene) if (!m.has(k.product_id!)) m.set(k.product_id!, k.id);
  return m;
}

export type UlozenaPolozka = {
  id: string;
  name: string;
  product_id?: string | null;
  invoiced_quantity?: unknown;
};

export type PlanPoloziek<T> = {
  /** Položky, ktoré ostávajú — aj so zmenami (id ostáva, väzba z faktúr sa nestratí). */
  upravit: (T & { id: string; position: number })[];
  pridat: (T & { position: number })[];
  zmazat: string[];
  /** Názvy odstránených položiek, ktoré sú už (čiastočne) vyfakturované. */
  vyfakturovaneOdstranene: string[];
};

/**
 * Ako zapísať upravené položky objednávky. Položky sa už neprepisujú celé —
 * riadky faktúr na ne ukazujú cez `sales_order_item_id`, nové id by väzbu
 * zahodilo. Párovanie: najprv podľa `id` z formulára, potom (formulár bez id,
 * napr. staršia karta) podľa `product_id|name`. Odstrániť vyfakturovanú
 * položku nejde — faktúra na ňu ostáva.
 */
export function planPoloziek<T extends { id?: string | null; name: string; product_id?: string | null }>(
  ulozene: UlozenaPolozka[],
  nove: T[],
): PlanPoloziek<T> {
  const volne = new Map((ulozene ?? []).map((p) => [p.id, p]));
  const kluc = (p: { product_id?: string | null; name: string }) => `${p.product_id ?? ""}|${p.name}`;
  const upravit: PlanPoloziek<T>["upravit"] = [];
  const pridat: PlanPoloziek<T>["pridat"] = [];

  nove.forEach((p, position) => {
    let id = p.id && volne.has(p.id) ? p.id : null;
    if (!id && !p.id) {
      for (const u of volne.values()) {
        if (kluc(u) === kluc(p)) {
          id = u.id;
          break;
        }
      }
    }
    if (id) {
      volne.delete(id);
      upravit.push({ ...p, id, position });
    } else {
      const { id: _bezId, ...zvysok } = p;
      pridat.push({ ...(zvysok as T), position });
    }
  });

  const zmazat = [...volne.keys()];
  const vyfakturovaneOdstranene = [...volne.values()]
    .filter((p) => cislo(p.invoiced_quantity) > 0)
    .map((p) => p.name);
  return { upravit, pridat, zmazat, vyfakturovaneOdstranene };
}

export type ZadanieZalohy = { percento: number } | { suma: number };

/**
 * „30 %“ / „30%“ → percento, „500“ / „500,50“ → suma s DPH. Neplatné alebo
 * nulové zadanie → null; percento nad 100 tiež.
 */
export function zadanieZalohy(text: string | null | undefined): ZadanieZalohy | null {
  const t = String(text ?? "").trim().replace(/\s+/g, "");
  if (!t) return null;
  const percento = t.endsWith("%");
  const n = Number(t.replace("%", "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (percento) return n <= 100 ? { percento: n } : null;
  return { suma: centy(n) };
}

export type RiadokZalohy = {
  name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
};

/**
 * Riadky zálohovej faktúry z objednávky — jeden na každú sadzbu DPH, aby
 * pomer sadzieb sedel s objednávkou (daňový doklad k platbe a odpočet zálohy
 * na ostrej faktúre ho rozdeľujú podľa sadzieb). Počíta sa zo zostávajúcej
 * (nevyfakturovanej) hodnoty objednávky. Percento sa berie zo základu, suma je
 * s DPH a prepočíta sa koeficientom na celú objednávku. Zálohová faktúra nie
 * je daňový doklad — DPH tu len rozpisuje sumu, nič sa nepriznáva.
 */
export function riadkyZalohyZObjednavky(
  polozky: PolozkaObjednavky[],
  zadanie: ZadanieZalohy,
  cisloObjednavky: string,
  /** Text riadku v jazyku používateľa; predvolene slovensky. */
  vlastnyPopis?: string,
): RiadokZalohy[] {
  const zaklady = new Map<number, number>();
  for (const p of polozky ?? []) {
    const zaklad = zostavaVybavit(p) * cislo(p.unit_price);
    if (zaklad <= 0) continue;
    const s = cislo(p.vat_rate);
    zaklady.set(s, (zaklady.get(s) ?? 0) + zaklad);
  }
  if (!zaklady.size) return [];
  const spoluSDph = [...zaklady].reduce((s, [sadzba, z]) => s + z * (1 + sadzba / 100), 0);
  if (spoluSDph <= 0) return [];
  const k =
    "percento" in zadanie
      ? Math.min(zadanie.percento, 100) / 100
      : Math.min(zadanie.suma / spoluSDph, 1);
  const popis =
    vlastnyPopis ??
    ("percento" in zadanie
      ? `Záloha ${zadanie.percento} % k objednávke ${cisloObjednavky}`
      : `Záloha k objednávke ${cisloObjednavky}`);
  return [...zaklady]
    .sort((a, b) => b[0] - a[0])
    .map(([sadzba, zaklad]) => ({
      name: zaklady.size > 1 ? `${popis} (DPH ${sadzba} %)` : popis,
      quantity: 1,
      unit: "ks",
      // Päť desatinných miest ako ceny v cenníku — súčet s DPH sedí na zadanú sumu.
      unit_price: Math.round(zaklad * k * 1e5) / 1e5,
      vat_rate: sadzba,
    }));
}
