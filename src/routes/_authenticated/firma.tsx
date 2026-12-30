import { MENY } from "@/lib/faktero/mena";
import { VlastnySmtp } from "@/components/faktero/VlastnySmtp";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useSkokNaKotvu } from "@/hooks/useSkokNaKotvu";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId, oznamZmenuFiriem } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { toast } from "sonner";
import { IcoLookupButton } from "@/components/faktero/IcoLookupButton";
import { CompanyNameAutocomplete } from "@/components/faktero/CompanyNameAutocomplete";
import { mergeCompanyAutofill } from "@/lib/faktero/company-autofill";

import { VyberKrajiny } from "@/components/faktero/VyberKrajiny";
import { VyberRezimuDph } from "@/components/faktero/VyberRezimuDph";
import { PlatitelDphObdobie } from "@/components/faktero/PlatitelDphObdobie";
import { PlatitelDphRegister } from "@/components/faktero/PlatitelDphRegister";
import { UpozornenieKleinunternehmer } from "@/components/faktero/UpozornenieKleinunternehmer";
import { zosuladSchemu } from "@/lib/faktero/dph-rezim";
import { krajinaDane } from "@/lib/faktero/vat-rates";
import { chybyIdentifikatorovDe, popiskyIdentifikatorov } from "@/lib/faktero/firma-de";
import { zabudniKrajinuDane, zabudniRezimDph } from "@/lib/faktero/krajina-firmy";
import { BankoveUctyFirmy } from "@/components/faktero/banka/BankoveUctyFirmy";
import { EditorOpravneni, VysvetlenieRoli } from "@/components/faktero/pristupy/Opravnenia";
import { TechnickaPodpora, UdajeClena } from "@/components/faktero/pristupy/ClenFirmy";
import { Kopirovatelne, PoleSKopirovanim } from "@/components/faktero/Kopirovat";
import { suhrnOpravneni, type Opravnenia } from "@/lib/faktero/opravnenia";
import { potvrd } from "@/lib/potvrdenie";
import { domacaMena } from "@/lib/faktero/kurzy";
import { ukazkaCisla } from "@/lib/faktero/ciselne-rady";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { useClenstvoFirmy } from "@/lib/faktero/use-opravnenia";
import { jeAdminRola } from "@/lib/faktero/opravnenia";
import { overZapis, textChybyZapisu } from "@/lib/faktero/over-zapis";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { PoleZapisVRegistri } from "@/components/faktero/ZapisVRegistri";
import {
  TestovaciaFirmaClenovia,
  TestovaciaFirmaSekcia,
  useNazovSkutocnejFirmy,
} from "@/components/faktero/TestovaciaFirmaNastavenia";
import { nastaveniaTestovacej } from "@/lib/faktero/testovacia-firma-ui";
export const Route = createFileRoute("/_authenticated/firma")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Firma — Faktero") }],
  }),
  component: CompanyPage,
});

function CompanyPage() {
  const { t } = useT();
  const [c, setC] = useState<any>(null);
  /* Firmu, bankové účty a používateľov mení len majiteľ alebo admin
     (`is_company_admin`). Ostatní vidia stránku len na čítanie (S-13). */
  const clen = useClenstvoFirmy();
  const spravca = clen.nacitane && jeAdminRola(clen.rola);
  /* Po vymazaní údajov testovacej firmy sa firma načíta znova. */
  const [nacitanie, setNacitanie] = useState(0);
  useEffect(() => {
    const id = getActiveCompanyId();
    if (!id) return;
    supabase
      .from("companies")
      .select("*")
      .eq("id", id)
      .single()
      .then(({ data }) => setC(data));
  }, [nacitanie]);
  /* Testovacia firma: vysvetlenie, vymazanie údajov, členovia len v skutočnej. */
  const test = nastaveniaTestovacej(c, clen.nacitane ? clen.rola : null);
  const nazovSkutocnej = useNazovSkutocnejFirmy(c);
  // Hľadanie v hlavičke otvára aj časti stránky (#bankove-ucty, #upomienky, #pouzivatelia).
  useSkokNaKotvu(Boolean(c));
  if (!c)
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!spravca) return toast.error(t("Údaje firmy môže meniť len majiteľ alebo administrátor."));
    // `companies.name` je NOT NULL, ale prázdny text by prešiel (S-15).
    if (!String(c.name ?? "").trim()) return toast.error(t("Vyplňte názov firmy."));
    if (c.vat_payer_od && c.vat_payer_do && String(c.vat_payer_od) > String(c.vat_payer_do))
      return toast.error(t("Dátum „Platiteľ DPH od“ musí byť pred dátumom „Platiteľ DPH do“."));
    // IBAN a SWIFT spravujú Bankové účty nižšie — uloženie firmy ich nesmie
    // prepísať hodnotou z času, keď sa stránka otvorila.
    // Stav overenia v registri DPH zapisuje len server — staré hodnoty z načítania sa neposielajú.
    const {
      id,
      created_at,
      updated_at,
      created_by,
      iban: _iban,
      swift: _swift,
      dph_overit_od: _overit,
      dph_overene_at: _overene,
      // Väzbu testovacej firmy na skutočnú mení len databáza (spúšťač).
      testovacia_pre: _testovaciaPre,
      ...patch
    } = c;
    /* RLS pri odmietnutí nevráti chybu, len nula riadkov — bez `.select`
       by sa ukázalo „Uložené“, hoci sa nič neuložilo (S-13). */
    try {
      overZapis(await supabase.from("companies").update(patch).eq("id", id).select("id"));
    } catch (chyba) {
      return toast.error(textChybyZapisu(chyba, t));
    }
    // Krajina určuje sadzby DPH a formuláre si ju pamätajú — po zmene sa musí
    // zabudnúť, inak by faktúra ďalej ponúkala sadzby predchádzajúcej krajiny.
    zabudniKrajinuDane(id);
    zabudniRezimDph(id);
    // Názov a krajinu ukazuje aj menu — zoznam firiem sa inak neobnoví.
    oznamZmenuFiriem();
    toast.success(t("Uložené"));
  }

  const f = (k: string) => (v: string) => setC({ ...c, [k]: v });
  /*
    Nemecká firma: Steuernummer ide do `dic`, USt-IdNr. do `ic_dph`, IČO je
    nepovinné a vyhľadanie v registri (FinStat/ARES) pre ňu nemá zmysel.
  */
  const jeDe = krajinaDane(c.country) === "DE";
  const popisky = popiskyIdentifikatorov(c.country);
  const chybyDe = jeDe ? chybyIdentifikatorovDe(c) : [];
  return (
    <>
      <PageHeader title={t("Firma")} description={t("Údaje, ktoré sa zobrazia na faktúrach.")} />
      <PageBody>
        {test.sekcia && (
          <TestovaciaFirmaSekcia
            companyId={c.id}
            nazovSkutocnej={nazovSkutocnej ?? ""}
            smieVymazat={test.vymazanie}
            onVymazane={() => setNacitanie((n) => n + 1)}
          />
        )}
        {clen.nacitane && !spravca && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
          >
            {t(
              "Údaje firmy, bankové účty a používateľov môže meniť len majiteľ alebo administrátor. Vidíte ich len na čítanie.",
            )}
          </div>
        )}
        {/* `fieldset disabled` vypne všetky polia aj tlačidlá vnútri naraz. */}
        <fieldset disabled={!spravca} className="min-w-0">
        <form
          onSubmit={save}
          className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2 sm:p-6"
        >
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold">{t("Názov *")}</span>
            {/* Ikona sedí na strede políčka (38 px), nie celého bloku — pod ním býva hláška z registra. */}
            <PoleSKopirovanim
              hodnota={c.name}
              popis={t("Názov firmy")}
              className="mt-1 [&>button]:top-[19px]"
            >
              <CompanyNameAutocomplete
                value={c.name ?? ""}
                onChange={f("name")}
                className="w-full rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm focus:border-primary focus:outline-none"
                onPick={(d, { auto }) =>
                  setC((prev: any) =>
                    mergeCompanyAutofill(prev ?? {}, d, {
                      mode: auto ? "fill-empty" : "overwrite",
                    }),
                  )
                }
              />
            </PoleSKopirovanim>
          </label>
          {/* IČO s tlačidlom na celom riadku, DIČ a IČ DPH pod ním; políčko
              najmenej 14 rem (Tony 30. 12. 2026). */}
          <label className="col-span-full block min-w-0">
            <span className="text-sm font-semibold">{t(popisky.ico)}</span>
            {/* Tlačidlo sa nezmenší — česky je jeho text dlhší; keď sa nezmestí, prejde pod políčko. */}
            <div className="mt-1 flex min-w-0 max-w-xl flex-wrap -space-x-px items-start">
              {/* Ikona kopírovania je vnútri políčka, tlačidlo ARES ostáva vedľa neho. */}
              <PoleSKopirovanim
                hodnota={c.ico}
                popis={t(popisky.ico)}
                className="min-w-[min(14rem,100%)] flex-1 focus-within:z-10"
              >
                <input
                  value={c.ico ?? ""}
                  onChange={(e) => f("ico")(e.target.value)}
                  inputMode={jeDe ? undefined : "numeric"}
                  className={`h-10 w-full min-w-0 border border-input bg-background py-2 pl-3 pr-9 text-sm ${jeDe ? "rounded-md" : "rounded-l-md"}`}
                />
              </PoleSKopirovanim>
              {!jeDe && (
                <IcoLookupButton
                  ico={c.ico ?? ""}
                  krajina={c.country}
                  aktualne={{ name: c.name, dic: c.dic, ic_dph: c.ic_dph, street: c.street, city: c.city, zip: c.zip }}
                  onResult={(d, { auto }) =>
                    setC((prev: any) =>
                      mergeCompanyAutofill(prev ?? {}, d, {
                        mode: auto ? "fill-empty" : "overwrite",
                      }),
                    )
                  }
                />
              )}
            </div>
          </label>
          <In
            label={popisky.dic}
            value={c.dic ?? ""}
            onChange={f("dic")}
            placeholder={jeDe ? "12/345/67890" : undefined}
          />
          <In
            label={popisky.icDph}
            value={c.ic_dph ?? ""}
            onChange={f("ic_dph")}
            placeholder={jeDe ? "DE123456789" : undefined}
          />
          {jeDe && (
            <>
              <In
                label="Registergericht"
                value={c.registergericht ?? ""}
                onChange={f("registergericht")}
                placeholder="Amtsgericht München"
              />
              <In
                label="Handelsregister-Nr."
                value={c.handelsregister_nr ?? ""}
                onChange={f("handelsregister_nr")}
                placeholder="HRB 123456"
              />
              <In
                label="Geschäftsführer"
                value={c.geschaeftsfuehrer ?? ""}
                onChange={f("geschaeftsfuehrer")}
              />
              <p className="self-end text-xs text-muted-foreground">
                {t("Registergericht, číslo HRB a konateľ sa vytlačia do päty faktúry.")}
              </p>
              {chybyDe.length > 0 && (
                <ul className="sm:col-span-2 space-y-1 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
                  {chybyDe.map((ch) => (
                    <li key={ch}>{t(ch)}</li>
                  ))}
                </ul>
              )}
            </>
          )}
          {/* SK/CZ: zápis v OR (§ 3a ObZ, § 435 OZ). DE má vlastné polia Handelsregister vyššie. */}
          {!jeDe && (
            <PoleZapisVRegistri
              firma={c}
              onZmena={(zmena) => setC((prev: any) => ({ ...prev, ...zmena }))}
            />
          )}
          <In label="Email" value={c.email ?? ""} onChange={f("email")} />
          <In full label="Ulica" value={c.street ?? ""} onChange={f("street")} />
          <In label="Mesto" value={c.city ?? ""} onChange={f("city")} />
          <In label="PSČ" value={c.zip ?? ""} onChange={f("zip")} />
          {/* Krajina prepína režim sadzieb DPH, tak sa vyberá, nepíše. */}
          <VyberKrajiny
            hodnota={c.country}
            onZmena={(v) =>
              setC((prev: any) => ({
                ...prev,
                country: v,
                vat_scheme: zosuladSchemu(prev.vat_scheme, krajinaDane(v), Boolean(prev.vat_payer)),
                // Mena faktúr nasleduje domácu menu krajiny, ak ju nikto nezmenil vedome.
                default_currency:
                  (prev.default_currency ?? "EUR") === domacaMena(prev.country)
                    ? domacaMena(v)
                    : prev.default_currency,
              }))
            }
          />
          <VyberRezimuDph
            krajina={c.country}
            platitel={Boolean(c.vat_payer)}
            schema={c.vat_scheme}
            icDph={c.ic_dph}
            onZmena={({ platitel, schema }) =>
              setC((prev: any) => ({ ...prev, vat_payer: platitel, vat_scheme: schema }))
            }
          />
          {/* Platiteľ od/do — spätná registrácia a zrušenie; rozhoduje DUZP dokladu. */}
          <PlatitelDphObdobie
            firma={c}
            onZmena={(zmena) => setC((prev: any) => ({ ...prev, ...zmena }))}
          />
          <PlatitelDphRegister
            companyId={c.id}
            firma={c}
            onAuto={(zapnute) => setC((prev: any) => ({ ...prev, dph_auto_overenie: zapnute }))}
            onPrevzate={(zmena) => {
              setC((prev: any) => ({ ...prev, ...zmena }));
              // Formuláre si pamätajú režim DPH firmy — po zmene ho treba zabudnúť.
              zabudniRezimDph(c.id);
            }}
          />
          <div className="sm:col-span-2 empty:hidden">
            <UpozornenieKleinunternehmer firma={c} />
          </div>
          {/* § 68d je slovenská/česká veta; nemecká Ist-Versteuerung vetu na faktúre nemá. */}
          {Boolean(c.vat_payer) && !jeDe && (
            <label className="flex items-start gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={Boolean(c.dan_z_prijatej_platby)}
                onChange={(e) =>
                  setC((prev: any) => ({ ...prev, dan_z_prijatej_platby: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              />
              <span className="text-sm">
                {t("Uplatňujem daň na základe prijatia platby (§ 68d)")}
                <span className="block text-xs text-muted-foreground">
                  {t(
                    'Na každú faktúru pribudne veta „Daň sa uplatňuje na základe prijatia platby" — bez nej je doklad neúplný.',
                  )}
                </span>
              </span>
            </label>
          )}
          {/*
            Nemecký platiteľ: spôsob zdaňovania (§ 13/§ 20 UStG) a obdobie UStVA
            (§ 18 UStG, § 46 UStDV). Kleinunternehmer UStVA nepodáva, tak sa mu to neponúka.
          */}
          {jeDe && Boolean(c.vat_payer) && c.vat_scheme !== "de_kleinunternehmer" && (
            <fieldset className="grid gap-4 rounded-lg border border-border p-4 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">{t("Umsatzsteuer-Voranmeldung")}</legend>
              <label className="block">
                <span className="text-sm font-semibold">{t("Spôsob zdaňovania")}</span>
                <select
                  value={c.de_versteuerung === "ist" ? "ist" : "soll"}
                  onChange={(e) => f("de_versteuerung")(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="soll">
                    {t("Versteuerung nach vereinbarten Entgelten (Soll)")}
                  </option>
                  <option value="ist">
                    {t("Versteuerung nach vereinnahmten Entgelten (Ist)")}
                  </option>
                </select>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t(
                    "Ist len s povolením Finanzamtu (§ 20 UStG) — daň z faktúr sa priznáva až v období, keď prišla platba.",
                  )}
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-semibold">{t("Voranmeldungszeitraum")}</span>
                <select
                  value={c.de_ustva_obdobie === "stvrtrocne" ? "stvrtrocne" : "mesacne"}
                  onChange={(e) => f("de_ustva_obdobie")(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="mesacne">{t("Mesačne")}</option>
                  <option value="stvrtrocne">{t("Štvrťročne")}</option>
                </select>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t("Určuje Finanzamt — mesačne pri dani za minulý rok nad 9 000 €.")}
                </span>
              </label>
              <label className="flex items-start gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={Boolean(c.de_dauerfrist)}
                  onChange={(e) =>
                    setC((prev: any) => ({ ...prev, de_dauerfrist: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                />
                <span className="text-sm">
                  {t("Dauerfristverlängerung")}
                  <span className="block text-xs text-muted-foreground">
                    {t(
                      "Termín UStVA sa posúva o mesiac (§ 46 UStDV). Pri mesačnom podávaní k nej patrí Sondervorauszahlung — 1/11 záloh za minulý rok, odpočíta sa v decembri (KZ 39).",
                    )}
                  </span>
                </span>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold">{t("Kurz pri faktúre v cudzej mene")}</span>
                <select
                  value={c.kurz_de_zdroj === "ecb_tageskurs" ? "ecb_tageskurs" : "bmf"}
                  onChange={(e) => f("kurz_de_zdroj")(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="bmf">{t("BMF-Monatskurs (§ 16 Abs. 6 UStG)")}</option>
                  <option value="ecb_tageskurs">
                    {t("Tageskurs EZB (mit Genehmigung des Finanzamts)")}
                  </option>
                </select>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t(
                    "Kým BMF kurz mesiaca nezverejní, použije sa predbežne kurz ECB a doklad sa potom prepočíta sám.",
                  )}
                </span>
              </label>
            </fieldset>
          )}
          <In label="Telefón" value={c.phone ?? ""} onChange={f("phone")} />
          <In label="Web" value={c.website ?? ""} onChange={f("website")} />
          {/* Predvolená mena firmy sa dedí do každého nového dokladu, takže
              práve tu voľný text škodí najviac. */}
          <label className="block">
            <span className="text-sm font-semibold">{t("Mena")}</span>
            <select
              value={c.default_currency ?? "EUR"}
              onChange={(e) => f("default_currency")(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {MENY.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} {m.symbol} — {t(m.name)}
                </option>
              ))}
            </select>
          </label>
          <div>
            <In
              label="Formát čísla faktúry"
              value={c.invoice_number_format ?? ""}
              onChange={f("invoice_number_format")}
            />
            <NumberingPreview companyId={c.id} format={c.invoice_number_format ?? ""} />
            <p className="mt-1 text-xs text-muted-foreground">
              {t(
                "Tokeny: {YYYY} rok, {YY} rok 2-cif., {MM} mesiac, {NN}–{NNNN} poradie (počet N = počet číslic). Ak formát obsahuje {MM}, poradie sa resetuje mesačne, inak ročne.",
              )}
            </p>
            <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
              {t(
                "Pozor: zmena šablóny uprostred roka rozdelí číselný rad — nové faktúry budú číslované podľa novej šablóny, staré zostanú nezmenené. Ak by nové číslo kolidovalo s existujúcim, poradie sa automaticky posunie na najbližšie voľné.",
              )}
            </p>
          </div>

          <label className="block">
            <span className="text-sm font-semibold">{t("Preferovaný účtovný systém")}</span>
            <select
              value={c.preferred_accounting_system ?? "pohoda"}
              onChange={(e) => setC({ ...c, preferred_accounting_system: e.target.value })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="pohoda">Pohoda</option>
              <option value="omega">Omega</option>
              <option value="money">Money</option>
              <option value="alfa_plus">Alfa Plus</option>
              <option value="other">{t("Iný")}</option>
            </select>
          </label>
          <div className="sm:col-span-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{t("Prepojenie s Pohodou")}</div>
                <div className="text-xs text-muted-foreground">
                  {t("Predkontácie, členenia DPH, čo sa posiela a balíček pre účtovníčku.")}
                </div>
              </div>
              <Link
                to="/uctovnictvo/pohoda"
                className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {t("Otvoriť")}
              </Link>
            </div>
          </div>
          <label className="sm:col-span-2 block">
            <span className="text-sm font-semibold">{t("Pätička faktúry")}</span>
            <PoleSKopirovanim
              hodnota={c.invoice_footer}
              popis={t("Pätička faktúry")}
              className="mt-1 [&>button]:top-1.5 [&>button]:translate-y-0"
            >
              <textarea
                rows={3}
                value={c.invoice_footer ?? ""}
                onChange={(e) => setC({ ...c, invoice_footer: e.target.value })}
                className="block w-full rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm"
              />
            </PoleSKopirovanim>
          </label>
          <div className="sm:col-span-2 mt-2 border-t border-border pt-4">
            <h2 className="mb-3 text-base font-semibold text-foreground">
              {t("E-mail")}
            </h2>
          </div>
          <In
            label="Meno odosielateľa"
            value={c.email_sender_name ?? ""}
            onChange={f("email_sender_name")}
          />
          <In
            label="Odpovedať na (Reply-To)"
            value={c.email_reply_to ?? ""}
            onChange={f("email_reply_to")}
          />
          <In
            full
            label="Predvolený predmet e-mailu"
            value={c.email_default_subject ?? ""}
            onChange={f("email_default_subject")}
          />
          <label className="sm:col-span-2 block">
            <span className="text-sm font-semibold">{t("Predvolená správa e-mailu")}</span>
            <PoleSKopirovanim
              hodnota={c.email_default_message}
              popis={t("Predvolená správa e-mailu")}
              className="mt-1 [&>button]:top-1.5 [&>button]:translate-y-0"
            >
              <textarea
                rows={5}
                value={c.email_default_message ?? ""}
                onChange={(e) => setC({ ...c, email_default_message: e.target.value })}
                className="block w-full rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm"
              />
            </PoleSKopirovanim>
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("Premenné:")} {"{invoice_number}"}, {"{due_date}"}, {"{total}"}, {"{company_name}"}
            </span>
          </label>
          {/* Upozornenie ide na e-mail firmy hore; uloží sa tlačidlom Uložiť ako ostatné polia. */}
          <label className="sm:col-span-2 flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={c.efaktura_upozornenie_email !== false}
              onChange={(e) => setC({ ...c, efaktura_upozornenie_email: e.target.checked })}
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{t("Upozornenie na prijatú eFaktúru")}</span>
              <span className="block text-xs text-muted-foreground">
                {t(
                  "Keď vám dodávateľ pošle eFaktúru, príde na e-mail firmy správa s odkazom na Prijaté eFaktúry. Viac eFaktúr naraz príde v jednom e-maile.",
                )}
              </span>
            </span>
          </label>
          <div className="sm:col-span-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{t("E-mailové šablóny")}</div>
                <div className="text-xs text-muted-foreground">
                  {t("Editor pre odoslanie faktúry, upomienky a žiadosti o schválenie.")}
                </div>
              </div>
              <Link
                to="/nastavenia/email-sablony"
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {t("Otvoriť editor")}
              </Link>
            </div>
          </div>
          <div className="sm:col-span-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{t("Vzhľad faktúry")}</div>
                <div className="text-xs text-muted-foreground">
                  {t("Logo, farba akcentu a pätička na PDF faktúrach.")}
                </div>
              </div>
              <Link
                to="/nastavenia/vzhlad-faktury"
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {t("Otvoriť editor")}
              </Link>
            </div>
          </div>

          <div id="upomienky" className="sm:col-span-2 mt-2 scroll-mt-24 border-t border-border pt-4">
            <h2 className="mb-3 text-base font-semibold text-foreground">
              {t("Automatické upomienky po splatnosti")}
            </h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={c.reminders_enabled ?? true}
                onChange={(e) => setC({ ...c, reminders_enabled: e.target.checked })}
              />
              {t("Zapnúť automatické upomienky")}
            </label>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("Komu a kedy upomienky odišli, nájdete v")}{" "}
              <Link to="/faktury/upomienky" className="font-semibold text-primary underline-offset-2 hover:text-primary-hover hover:underline">
                {t("Odoslaných upomienkach")}
              </Link>
              .
            </p>
          </div>
          <label className="block">
            <span className="text-sm font-semibold">{t("Dní po splatnosti — 1. upomienka")}</span>
            <input
              type="number"
              min={1}
              value={c.reminder_days_1 ?? 3}
              onChange={(e) => setC({ ...c, reminder_days_1: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t("Dní po splatnosti — 2. upomienka")}</span>
            <input
              type="number"
              min={1}
              value={c.reminder_days_2 ?? 7}
              onChange={(e) => setC({ ...c, reminder_days_2: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t("Dní po splatnosti — 3. upomienka")}</span>
            <input
              type="number"
              min={1}
              value={c.reminder_days_3 ?? 14}
              onChange={(e) => setC({ ...c, reminder_days_3: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          {[1, 2, 3].map((n) => (
            <div key={n} className="sm:col-span-2 grid gap-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-sm font-semibold text-foreground">
                {t("{n}. upomienka — e-mail", { n })}
              </div>
              <PoleSKopirovanim hodnota={c[`reminder_subject_${n}`]} popis={t("Predmet upomienky")}>
                <input
                  placeholder={t("Predmet (napr. Upomienka: Faktúra {invoice_number})")}
                  value={c[`reminder_subject_${n}`] ?? ""}
                  onChange={(e) => setC({ ...c, [`reminder_subject_${n}`]: e.target.value })}
                  className="w-full rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm"
                />
              </PoleSKopirovanim>
              <PoleSKopirovanim
                hodnota={c[`reminder_message_${n}`]}
                popis={t("Text upomienky")}
                className="[&>button]:top-1.5 [&>button]:translate-y-0"
              >
                <textarea
                  rows={4}
                  placeholder={t(
                    "Text upomienky (premenné: {invoice_number}, {due_date}, {total}, {company_name}, {iban}, {variable_symbol})",
                  )}
                  value={c[`reminder_message_${n}`] ?? ""}
                  onChange={(e) => setC({ ...c, [`reminder_message_${n}`]: e.target.value })}
                  className="block w-full rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm"
                />
              </PoleSKopirovanim>
            </div>
          ))}

          {spravca && (
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="rounded-md bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {t("Uložiť zmeny")}
              </button>
            </div>
          )}
        </form>

        <div id="bankove-ucty" className="mt-6 scroll-mt-24">
          <BankoveUctyFirmy companyId={c.id} />
        </div>

        <VlastnySmtp companyId={c.id} />

        {test.clenoviaZablokovani ? (
          <TestovaciaFirmaClenovia nazovSkutocnej={nazovSkutocnej ?? ""} />
        ) : (
          <TeamSection companyId={c.id} spravca={spravca} />
        )}
        </fieldset>
      </PageBody>
    </>
  );
}

const ROLA_POPIS: Record<string, string> = {
  owner: "Majiteľ",
  admin: "Administrátor",
  accountant: "Účtovník",
  employee: "Používateľ",
  custom: "Vlastný prístup",
};

function TeamSection({ companyId, spravca }: { companyId: string; spravca: boolean }) {
  const { t, jazyk } = useT();
  const datum = (d: string) => new Date(d).toLocaleDateString(lokalJazyka(jazyk));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "accountant" | "employee" | "custom">("employee");
  /** Oblasti pri pozvánke s vlastným prístupom. */
  const [oprPozvanky, setOprPozvanky] = useState<Opravnenia>({});
  /** Člen, ktorému sa práve upravuje vlastný prístup. */
  const [upravuje, setUpravuje] = useState<{ userId: string; opr: Opravnenia } | null>(null);
  const [invs, setInvs] = useState<any[]>([]);
  const [clenovia, setClenovia] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  /** Odkaz na poslednú pozvánku — ukáže sa, keď e-mail neodišiel. */
  const [odkaz, setOdkaz] = useState<string | null>(null);

  async function load() {
    const { listInvitationsFn, listMembersFn } =
      await import("@/lib/faktero/invitations.functions");
    try {
      const rows = await listInvitationsFn({ data: { company_id: companyId } });
      setInvs(rows as any[]);
    } catch (e: any) {
      console.error(e);
    }
    try {
      const m = await listMembersFn({ data: { company_id: companyId } });
      setClenovia(m as any[]);
    } catch (e: any) {
      // Bežný člen zoznam prístupov nevidí — nie je to chyba, len nemá právo.
      setClenovia([]);
    }
  }

  async function zmenRolu(userId: string, novaRola: string, opravnenia?: Opravnenia) {
    const { changeMemberRoleFn } = await import("@/lib/faktero/invitations.functions");
    try {
      await changeMemberRoleFn({
        data: {
          company_id: companyId,
          user_id: userId,
          role: novaRola as any,
          permissions: opravnenia,
        },
      });
      toast.success(novaRola === "custom" ? t("Prístup uložený") : t("Rola zmenená"));
      setUpravuje(null);
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Rolu sa nepodarilo zmeniť"));
    }
  }

  async function odober(userId: string, popis: string) {
    if (!(await potvrd(t("Odobrať prístup do firmy používateľovi {popis}?", { popis })))) return;
    const { removeMemberFn } = await import("@/lib/faktero/invitations.functions");
    try {
      await removeMemberFn({ data: { company_id: companyId, user_id: userId } });
      toast.success(t("Prístup odobratý"));
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Prístup sa nepodarilo odobrať"));
    }
  }
  useEffect(() => {
    load();
  }, [companyId]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (role === "custom" && !Object.keys(oprPozvanky).length) {
      toast.error(t("Vyberte aspoň jednu oblasť, ku ktorej bude mať prístup."));
      return;
    }
    setBusy(true);
    try {
      const { createInvitationFn } = await import("@/lib/faktero/invitations.functions");
      const r: any = await createInvitationFn({
        data: {
          company_id: companyId,
          email,
          role,
          permissions: role === "custom" ? oprPozvanky : undefined,
        },
      });
      if (r?.emailOdoslany) {
        toast.success(t("Pozvánka odoslaná na {email}", { email }));
        setOdkaz(null);
      } else {
        // Pozvánka platí aj tak — treba len poslať odkaz ručne.
        toast.warning(
          t("Pozvánka je vytvorená, ale e-mail neodišiel. {chyba} Pošlite kolegovi odkaz nižšie.", {
            chyba: r?.chybaEmailu ?? "",
          }),
        );
        setOdkaz(r?.odkaz ?? null);
      }
      setEmail("");
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba pri pozývaní"));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!(await potvrd(t("Zrušiť pozvánku?")))) return;
    const { revokeInvitationFn } = await import("@/lib/faktero/invitations.functions");
    await revokeInvitationFn({ data: { id } });
    load();
  }

  return (
    <div id="pouzivatelia" className="mt-6 scroll-mt-24 rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 className="text-base font-semibold">{t("Používatelia a pozvánky")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(
          "Pozvite kolegu alebo účtovníka na e-mail. Prijatie pozvánky ich pripojí k tejto firme.",
        )}
      </p>
      <VysvetlenieRoli />

      {clenovia && clenovia.length > 0 && (
        <div className="mt-5 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Kto má prístup")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Rola")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Telefón, číslo zamestnanca, projekt")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Od")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold"><span className="sr-only">{t("Akcie")}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {clenovia.map((m) => (
                <tr key={m.user_id}>
                  <td className="p-3">
                    {m.full_name ? (
                      <>
                        <Kopirovatelne hodnota={m.full_name} popis={t("Meno")} />
                        {" · "}
                      </>
                    ) : (
                      ""
                    )}
                    {m.email ? (
                      <Kopirovatelne hodnota={m.email} popis={t("E-mail")} />
                    ) : (
                      m.user_id.slice(0, 8)
                    )}
                    {m.je_to_ja && (
                      <span className="ml-2 text-xs text-muted-foreground">{t("(vy)")}</span>
                    )}
                  </td>
                  <td className="p-3">
                    {m.podpora_do ? (
                      <div className="max-w-xs text-xs">
                        <div className="font-semibold text-foreground">
                          {t("Technická podpora Faktero")}
                        </div>
                        <div className="text-muted-foreground">
                          {t("dočasný prístup do {datum}", { datum: datum(m.podpora_do) })}
                        </div>
                      </div>
                    ) : (
                      <>
                        <select aria-label={t("Rola")}
                          value={upravuje?.userId === m.user_id ? "custom" : m.role}
                          onChange={(e) =>
                            // Vlastný prístup potrebuje oblasti — najprv sa vyklikajú, uloží sa potom.
                            e.target.value === "custom"
                              ? setUpravuje({
                                  userId: m.user_id,
                                  opr: (m.permissions ?? {}) as Opravnenia,
                                })
                              : zmenRolu(m.user_id, e.target.value)
                          }
                          className="rounded-md border border-input bg-background px-2 py-1 text-sm"
                        >
                          <option value="owner">{t("Majiteľ")}</option>
                          <option value="admin">{t("Administrátor")}</option>
                          <option value="accountant">{t("Účtovník")}</option>
                          <option value="employee">{t("Používateľ")}</option>
                          <option value="custom">{t("Vlastný prístup")}</option>
                        </select>
                        {m.role === "custom" && upravuje?.userId !== m.user_id && (
                          <div className="mt-1 max-w-xs text-xs text-muted-foreground">
                            {suhrnOpravneni(m.permissions)}{" "}
                            <button
                              type="button"
                              onClick={() =>
                                setUpravuje({
                                  userId: m.user_id,
                                  opr: (m.permissions ?? {}) as Opravnenia,
                                })
                              }
                              className="font-semibold text-primary hover:text-primary-hover hover:underline"
                            >
                              {t("Upraviť")}
                            </button>
                          </div>
                        )}
                        {upravuje?.userId === m.user_id && (
                          <div className="mt-2 min-w-[20rem]">
                            <EditorOpravneni
                              hodnota={upravuje?.opr ?? {}}
                              onZmena={(opr) => setUpravuje({ userId: m.user_id, opr })}
                            />
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const opr = upravuje?.opr ?? {};
                                  if (!Object.keys(opr).length)
                                    return toast.error(t("Vyberte aspoň jednu oblasť."));
                                  zmenRolu(m.user_id, "custom", opr);
                                }}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                              >
                                {t("Uložiť prístup")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setUpravuje(null)}
                                className="rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent"
                              >
                                {t("Zrušiť")}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="p-3 align-top">
                    <UdajeClena companyId={companyId} clen={m} onUlozene={load} />
                  </td>
                  <td className="whitespace-nowrap p-3 text-muted-foreground tabular-nums">{datum(m.created_at)}</td>
                  <td className="p-3 text-right">
                    {spravca && (
                      <button
                        type="button"
                        onClick={() => odober(m.user_id, m.email ?? t("tento účet"))}
                        className="whitespace-nowrap text-xs font-semibold text-destructive hover:underline"
                      >
                        {t("Odobrať prístup")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {clenovia && clenovia.length > 0 && <TechnickaPodpora companyId={companyId} onZmena={load} />}

      {spravca && (
      <form onSubmit={invite} className="mt-5 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-sm font-semibold">{t("Email")}</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="kolega@firma.sk"
            className="mt-1 w-64 max-w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t("Rola")}</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            className="mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="employee">{t("Používateľ")}</option>
            <option value="accountant">{t("Účtovník")}</option>
            <option value="admin">{t("Administrátor")}</option>
            <option value="custom">{t("Vlastný prístup")}</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {busy ? t("Odosielam…") : t("Pozvať používateľa")}
        </button>
      </form>
      )}
      {spravca && role === "custom" && (
        <div className="mt-3">
          <p className="text-sm text-muted-foreground">
            {t("Vyberte, ku ktorým oblastiam bude mať pozvaný prístup:")}
          </p>
          <EditorOpravneni hodnota={oprPozvanky} onZmena={setOprPozvanky} />
        </div>
      )}

      {odkaz && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          <div className="font-semibold">{t("Odkaz na pozvánku")}</div>
          <div className="mt-1 break-all font-mono text-xs">{odkaz}</div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(odkaz);
              toast.success(t("Odkaz skopírovaný"));
            }}
            className="mt-2 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-semibold hover:bg-accent"
          >
            {t("Skopírovať")}
          </button>
        </div>
      )}

      {invs.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Email")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Rola")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Stav")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">{t("Vytvorené")}</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold"><span className="sr-only">{t("Akcie")}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invs.map((r) => {
                const expired = new Date(r.expires_at) < new Date();
                const status = r.accepted_at
                  ? "pozvanka::Prijaté"
                  : r.declined_at
                    ? "pozvanka::Odmietnuté"
                    : expired
                    ? "Expirované"
                    : "Čaká sa";
                return (
                  <tr key={r.id}>
                    <td className="p-3">
                      <Kopirovatelne hodnota={r.email} popis={t("E-mail")} />
                    </td>
                    <td className="p-3">
                      {t(ROLA_POPIS[r.role] ?? r.role)}
                      {r.role === "custom" && (
                        <div className="text-xs text-muted-foreground">
                          {suhrnOpravneni(r.permissions)}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <StavOdznak
                        ton={r.accepted_at ? "uspech" : r.declined_at || expired ? "zruseny" : "priebeh"}
                        maly
                      >
                        {t(status)}
                      </StavOdznak>
                    </td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground tabular-nums">{datum(r.created_at)}</td>
                    <td className="p-3 text-right">
                      {!r.accepted_at && (
                        <button
                          onClick={() => revoke(r.id)}
                          className="whitespace-nowrap text-xs font-semibold text-destructive hover:underline"
                        >
                          {t("Zrušiť")}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function In({
  label,
  value,
  onChange,
  full,
  placeholder,
  kopirovat = true,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  full?: boolean;
  placeholder?: string;
  /** Ikona kopírovania vnútri poľa (FAK-677); všetky textové polia firmy ju majú. */
  kopirovat?: boolean;
}) {
  const { t } = useT();
  const pole = (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full rounded-md border border-input bg-background py-2 pl-3 text-sm ${kopirovat ? "pr-9" : "mt-1 pr-3"}`}
    />
  );
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="text-sm font-semibold">{t(label)}</span>
      {kopirovat ? (
        <PoleSKopirovanim hodnota={value} popis={t(label)} className="mt-1">
          {pole}
        </PoleSKopirovanim>
      ) : (
        pole
      )}
    </label>
  );
}

/**
 * Náhľad ďalšieho čísla faktúry (S-12). Čísla dáva číselný rad
 * (`number_series`) — keď ho firma má, náhľad pýta to isté, čo generátor pri
 * uložení (`faktero_next_invoice_number`, nič nerezervuje), a formát tu je len
 * šablóna pre nový rad. Bez radu (ešte žiadna faktúra) sa ukáže prvé číslo
 * zo šablóny.
 */
function NumberingPreview({ companyId, format }: { companyId: string; format: string }) {
  const { t } = useT();
  const [preview, setPreview] = useState<string | null>(null);
  const [rad, setRad] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const casovac = setTimeout(async () => {
      const { data: rady } = await supabase
        .from("number_series")
        .select("id, name, is_default")
        .eq("company_id", companyId)
        .eq("kind", "invoice")
        .eq("active", true)
        .order("is_default", { ascending: false })
        .limit(1);
      const r = rady?.[0] as { id: string; name: string } | undefined;
      if (r) {
        const { data, error } = await supabase.rpc("faktero_next_invoice_number", {
          _company_id: companyId,
          _issue_date: null,
          _type: "regular",
          _series_id: r.id,
        } as never);
        if (cancelled) return;
        setRad(r.name);
        setPreview(error ? null : ((data as { invoice_number?: string } | null)?.invoice_number ?? null));
        return;
      }
      if (cancelled) return;
      setRad(null);
      setPreview(ukazkaCisla((format || "").trim() || "{YYYY}{NNNN}", 1));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(casovac);
    };
  }, [companyId, format]);

  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {t("Ďalšie číslo:")}{" "}
      <span className="font-mono font-semibold tabular-nums text-foreground">{preview ?? "…"}</span>
      {rad && (
        <>
          {" · "}
          {t("podľa číselného radu „{rad}“ —", { rad })}{" "}
          <Link to={"/ciselne-rady" as any} className="font-medium text-primary hover:underline">
            {t("upraviť v Číselných radoch")}
          </Link>
        </>
      )}
    </p>
  );
}
