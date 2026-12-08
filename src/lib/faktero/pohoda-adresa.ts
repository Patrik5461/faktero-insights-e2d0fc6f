/**
 * Partner dokladu a Adresár POHODY.
 *
 * 1. `linkToAddress="true"` (type.xsd, addressType) prepojí adresu dokladu
 *    s Adresárom POHODY. POHODA hľadá podľa prvého neprázdneho z ico, dic,
 *    icdph, company, name a väzbu vytvorí, len keď nájde práve jednu adresu.
 *    Atribút dávame iba vtedy, keď adresa nesie IČO, DIČ alebo IČ DPH —
 *    hľadanie podľa samotného názvu by mohlo prepojiť nesprávneho partnera.
 * 2. Chýbajúci partner sa v Adresári založí (požiadavka 8. 12. 2026): pred
 *    doklad ide položka `adb:addressbook` s `add="true" update="false"`
 *    a filtrom podľa IČO (inak DIČ) — existujúcu adresu POHODA nechá tak,
 *    novú založí; doklad za ňou sa na ňu cez `linkToAddress` prepojí.
 *    Bez IČO aj DIČ sa nezakladá nič (podľa názvu by vznikali duplicity).
 */
export function zaciatokAdresyPartnera(adresa: string): string {
  return /<typ:(ico|dic|icDph)>/.test(adresa) ? `<typ:address linkToAddress="true">` : "<typ:address>";
}

/** Predpona položiek dávky, ktoré zakladajú chýbajúceho partnera. */
export const PREDPONA_ADRESY_PARTNERA = "ADR-";

/** Položka odpovede POHODY patrí založeniu partnera, nie dokladu. */
export function jeIdAdresyPartnera(id: string | null | undefined): boolean {
  return String(id ?? "").startsWith(PREDPONA_ADRESY_PARTNERA);
}

const hodnota = (xml: string, prvok: string): string =>
  (new RegExp(`<typ:${prvok}>([^<]*)</typ:${prvok}>`).exec(xml)?.[1] ?? "").trim();

/**
 * Pred prvý doklad každého partnera, ktorý sa prepája s Adresárom (a nie je
 * už spárovaný cez `extId`), vloží položku, ktorá partnera v Adresári založí,
 * ak tam podľa IČO (DIČ) ešte nie je. Hodnoty sú už escapované z dokladu.
 * Položka dávky `ADR-<id dokladu>`: opakovaný import ju POHODA odmietne ako
 * duplicitu dávky a aj keby nie, filter s `update="false"` nič nezmení.
 */
export function sAdresamiPartnerov(entries: string): string {
  // Ten istý partner (faktúra + interné doklady samozdanenia…) sa zakladá raz za balík.
  const uz = new Set<string>();
  return entries.replace(
    /(\n[ \t]*)<dat:dataPackItem id="([^"]*)" version="2\.0">[\s\S]*?<\/dat:dataPackItem>/g,
    (polozka, odsad: string, id: string) => {
      if (jeIdAdresyPartnera(id)) return polozka;
      const partner = /<(\w+):partnerIdentity>([\s\S]*?)<\/\1:partnerIdentity>/.exec(polozka);
      if (!partner || /<typ:extId>/.test(partner[2])) return polozka;
      const adresa = /<typ:address linkToAddress="true">([\s\S]*?)<\/typ:address>/.exec(partner[2])?.[1];
      if (!adresa) return polozka;
      const ico = hodnota(adresa, "ico");
      const dic = hodnota(adresa, "dic");
      if (!ico && !dic) return polozka;
      const filter = ico ? `<ftr:ico>${ico}</ftr:ico>` : `<ftr:dic>${dic}</ftr:dic>`;
      if (uz.has(filter)) return polozka;
      uz.add(filter);
      // Telefón a e-mail adresár nesie mimo adresy; z dokladu idú len údaje firmy.
      const karta = adresa.replace(/\n[ \t]*<typ:(email|phone|mobilPhone|fax)>[^<]*<\/typ:\1>/g, "").trimEnd();
      const druh = /<inv:invoiceType>(issued|received)/.exec(polozka)?.[1];
      const kluc = druh === "received" ? "\n        <adb:p1>true</adb:p1>" : druh === "issued" ? "\n        <adb:p2>true</adb:p2>" : "";
      return `${odsad}<dat:dataPackItem id="${(PREDPONA_ADRESY_PARTNERA + id).slice(0, 64)}" version="2.0">
    <adb:addressbook version="2.0">
      <adb:actionType>
        <adb:add add="true" update="false">
          <ftr:filter>
            ${filter}
          </ftr:filter>
        </adb:add>
      </adb:actionType>
      <adb:addressbookHeader>
        <adb:identity>
          <typ:address>${karta}
          </typ:address>
        </adb:identity>${kluc}
      </adb:addressbookHeader>
    </adb:addressbook>
  </dat:dataPackItem>${polozka}`;
    },
  );
}
