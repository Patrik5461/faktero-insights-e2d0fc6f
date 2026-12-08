/*
  Malá falošná databáza pre testy SP (len to, čo používajú odoslanie a
  synchronizácia): from().select().eq().in().not().or().order().limit()
  .maybeSingle()/single(), insert().select().single(), update().eq(),
  upsert(onConflict), delete().eq(), rpc(). Jedinečný index na
  sp_odoslane (company_id, druh, hash) pre stavy odosiela/prijate/neiste
  napodobňuje migráciu — vracia chybu 23505.
*/
type Riadok = Record<string, any>;

let pocitadlo = 0;
const noveId = () => `00000000-0000-4000-8000-${String(++pocitadlo).padStart(12, "0")}`;

export class FalosnaDb {
  tabulky: Record<string, Riadok[]> = {};
  rpcVolania: { meno: string; args: any }[] = [];
  obsahy = new Map<string, string>();
  tokeny = new Map<string, string>();

  from(tabulka: string) {
    this.tabulky[tabulka] ??= [];
    return new Dopyt(this, tabulka);
  }

  async rpc(meno: string, args: any) {
    this.rpcVolania.push({ meno, args });
    if (meno === "sp_uloz_obsah") {
      this.obsahy.set(args._id, args._obsah);
      return { data: null, error: null };
    }
    if (meno === "sp_obsah") return { data: this.obsahy.get(args._id) ?? null, error: null };
    if (meno === "sp_uloz_token") {
      this.tokeny.set(args._company_id, args._token);
      return { data: null, error: null };
    }
    if (meno === "sp_token") return { data: this.tokeny.get(args._company_id) ?? null, error: null };
    return { data: null, error: { message: `rpc ${meno} nepoznám` } };
  }
}

const UNIKATNE_STAVY = new Set(["odosiela", "prijate", "neiste"]);

class Dopyt {
  private filtre: ((r: Riadok) => boolean)[] = [];
  private akcia: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private hodnoty: any = null;
  private onConflict: string | null = null;
  private jeden: "single" | "maybe" | null = null;
  private vratit = false;

  constructor(
    private db: FalosnaDb,
    private tabulka: string,
  ) {}

  select(_s?: string) {
    if (this.akcia === "insert" || this.akcia === "upsert") this.vratit = true;
    return this;
  }
  insert(v: any) {
    this.akcia = "insert";
    this.hodnoty = v;
    return this;
  }
  update(v: any) {
    this.akcia = "update";
    this.hodnoty = v;
    return this;
  }
  upsert(v: any, o?: { onConflict?: string }) {
    this.akcia = "upsert";
    this.hodnoty = v;
    this.onConflict = o?.onConflict ?? null;
    return this;
  }
  delete() {
    this.akcia = "delete";
    return this;
  }
  eq(k: string, v: any) {
    this.filtre.push((r) => r[k] === v);
    return this;
  }
  in(k: string, v: any[]) {
    this.filtre.push((r) => v.includes(r[k]));
    return this;
  }
  not(k: string, _op: string, _v: any) {
    this.filtre.push((r) => r[k] != null);
    return this;
  }
  or(_s: string) {
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  maybeSingle() {
    this.jeden = "maybe";
    return this.vykonaj();
  }
  single() {
    this.jeden = "single";
    return this.vykonaj();
  }
  then(ok: (v: any) => any, zle?: (e: any) => any) {
    return this.vykonaj().then(ok, zle);
  }

  private async vykonaj(): Promise<{ data: any; error: any }> {
    const t = this.db.tabulky[this.tabulka]!;
    const vyber = () => t.filter((r) => this.filtre.every((f) => f(r)));
    const kontrolaUnikatu = (r: Riadok, okrem?: Riadok) => {
      if (this.tabulka !== "sp_odoslane" || !UNIKATNE_STAVY.has(r.stav)) return null;
      const kolizia = t.find(
        (x) =>
          x !== okrem &&
          x.company_id === r.company_id &&
          x.druh === r.druh &&
          x.hash === r.hash &&
          UNIKATNE_STAVY.has(x.stav),
      );
      return kolizia ? { code: "23505", message: "duplicate key" } : null;
    };
    if (this.akcia === "select") {
      const d = vyber();
      if (this.jeden) return { data: d[0] ?? null, error: null };
      return { data: d, error: null };
    }
    if (this.akcia === "insert") {
      const riadky = (Array.isArray(this.hodnoty) ? this.hodnoty : [this.hodnoty]).map((h: Riadok) => ({
        id: noveId(),
        created_at: new Date().toISOString(),
        ...h,
      }));
      for (const r of riadky) {
        const e = kontrolaUnikatu(r);
        if (e) return { data: null, error: e };
      }
      t.push(...riadky);
      return { data: this.jeden ? riadky[0] : riadky, error: null };
    }
    if (this.akcia === "update") {
      for (const r of vyber()) {
        const novy = { ...r, ...this.hodnoty };
        const e = kontrolaUnikatu(novy, r);
        if (e) return { data: null, error: e };
        Object.assign(r, this.hodnoty);
      }
      return { data: null, error: null };
    }
    if (this.akcia === "upsert") {
      const kluce = (this.onConflict ?? "id").split(",");
      for (const h of Array.isArray(this.hodnoty) ? this.hodnoty : [this.hodnoty]) {
        const existujuci = t.find((r) => kluce.every((k) => r[k] === h[k]));
        if (existujuci) Object.assign(existujuci, h);
        else t.push({ id: noveId(), ...h });
      }
      return { data: null, error: null };
    }
    const zostane = t.filter((r) => !this.filtre.every((f) => f(r)));
    this.db.tabulky[this.tabulka] = zostane;
    return { data: null, error: null };
  }
}
