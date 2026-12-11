/**
 * Svetlý a tmavý režim.
 *
 * Farby pre tmavý režim v `styles.css` existovali od začiatku a v komponentoch
 * je vyše sto tried `dark:` — chýbalo len to, čo triedu `dark` na stránku
 * nasadí. Toto je tá chýbajúca časť.
 *
 * Sú tri možnosti, nie dve: `system` znamená „ako to má telefón či počítač".
 * Bez nej by človek s nočným režimom v systéme musel Faktero prepínať ručne
 * dvakrát denne.
 */

export type Motiv = "svetly" | "tmavy" | "system";

export const KLUC_MOTIVU = "faktero.motiv";

/** Predvolene sa riadime systémom — je to najmenej prekvapivé. */
export const VYCHODZI: Motiv = "system";

/**
 * V mobilnej aplikácii je predvolený svetlý režim.
 *
 * Appka je navrhnutá ako svetlá — doklady, sumy a stavy sa čítajú na bielom.
 * Tmavý ostáva k dispozícii, ale zapína sa vedome, nie tým, že má človek
 * v telefóne nočný režim.
 */
export const VYCHODZI_APKA: Motiv = "svetly";

export function jeMotiv(hodnota: unknown): hodnota is Motiv {
  return hodnota === "svetly" || hodnota === "tmavy" || hodnota === "system";
}

/** Čo si človek zvolil. Nečitateľné úložisko nie je dôvod appku zhodiť. */
export function nacitajMotiv(vychodzi: Motiv = VYCHODZI): Motiv {
  try {
    const ulozene = localStorage.getItem(KLUC_MOTIVU);
    return jeMotiv(ulozene) ? ulozene : vychodzi;
  } catch {
    return vychodzi;
  }
}

/** Ako to má systém. Mimo prehliadača (server) predpokladáme svetlý. */
export function systemChceTmavy(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

/** Výsledok voľby — čo sa má naozaj zobraziť. */
export function vyslednyMotiv(volba: Motiv, systemTmavy: boolean): "svetly" | "tmavy" {
  if (volba === "system") return systemTmavy ? "tmavy" : "svetly";
  return volba;
}

/**
 * Verejný web (úvod a marketingové podstránky v jednom dizajne s úvodom).
 * Zdroj regulárneho výrazu je zdieľaný so skriptom do hlavičky, nech sa
 * zoznam nerozíde. Prihlásenie, registrácia, appka a verejné doklady
 * (faktura/$token …) sem nepatria.
 */
const VEREJNY_WEB_ZDROJ =
  "^/(?:$|(?:funkcie|efakturacia|uctovnici|vyvojari|pomoc|pravne|blog|nastroje|docs)(?:/|$)|(?:cennik|kontakt|bezpecnost|android|faktura-zadarmo|objednavka|zaciname)/?$)";
const VEREJNY_WEB = new RegExp(VEREJNY_WEB_ZDROJ);

export function jeVerejnyWeb(cesta: string): boolean {
  return VEREJNY_WEB.test(cesta);
}

/**
 * Verejný web je navrhnutý ako tmavý (FAK-675, od 4. 12. 2026 aj podstránky).
 * Kto si režim nevybral („Podľa systému“), vidí ho tmavý; svetlý dostane len
 * po výslovnej voľbe „Svetlý“ (Patrik 2. 12. 2026). Appka sa riadi systémom.
 */
export function motivStranky(volba: Motiv, systemTmavy: boolean, cesta: string): "svetly" | "tmavy" {
  if (volba === "system" && jeVerejnyWeb(cesta)) return "tmavy";
  return vyslednyMotiv(volba, systemTmavy);
}

/**
 * Nasadí motív na stránku.
 *
 * Trieda ide na `<html>`, nie na `<body>`: variant je definovaný ako
 * `&:is(.dark *)`, čiže platí pre **potomkov** označeného prvku. Na `<body>`
 * by sa samotné pozadie stránky nezmenilo.
 *
 * `color-scheme` mení aj to, čo kreslí prehliadač sám — posuvníky, výber
 * dátumu, políčka. Bez neho ostane v tmavom režime biely kalendár.
 */
export function nasadMotiv(volba: Motiv): void {
  try {
    const cesta = typeof location !== "undefined" ? location.pathname : "";
    const tmavy = motivStranky(volba, systemChceTmavy(), cesta) === "tmavy";
    const koren = document.documentElement;
    koren.classList.toggle("dark", tmavy);
    koren.style.colorScheme = tmavy ? "dark" : "light";
  } catch {
    /* bez DOM sa nedá nasadiť nič a nie je to chyba */
  }
}

/**
 * Stránka, ktorú vidí zákazník, je vždy svetlá.
 *
 * Verejný odkaz na faktúru či ponuku otvára niekto, kto Faktero nepozná a
 * nemá tu nastavený motív. Tmavý doklad podľa nastavenia jeho prehliadača
 * vyzerá ako chyba — papierový doklad je biely. Vracia funkciu, ktorá pôvodný
 * motív obnoví, keď sa stránka opustí.
 */
export function vynutSvetlyMotiv(): () => void {
  try {
    const koren = document.documentElement;
    const boloTmave = koren.classList.contains("dark");
    const povodnaSchema = koren.style.colorScheme;
    koren.classList.remove("dark");
    koren.style.colorScheme = "light";
    return () => {
      koren.classList.toggle("dark", boloTmave);
      koren.style.colorScheme = povodnaSchema;
    };
  } catch {
    return () => {};
  }
}

/**
 * Je práve tma? Pre veci mimo CSS — status bar telefónu farbu z triedy
 * `dark` prečítať nevie a musí ju dostať ako hodnotu.
 */
export function jeTmavy(volba: Motiv = nacitajMotiv(VYCHODZI_APKA)): boolean {
  return vyslednyMotiv(volba, systemChceTmavy()) === "tmavy";
}

/** Uloží voľbu a hneď ju nasadí. */
export function ulozMotiv(volba: Motiv): void {
  try {
    localStorage.setItem(KLUC_MOTIVU, volba);
  } catch {
    /* v súkromnom okne sa uložiť nedá; aspoň nech platí do zatvorenia */
  }
  nasadMotiv(volba);
}

/**
 * Sleduje zmenu systémového nastavenia.
 *
 * Má zmysel len pri voľbe `system` — kto si vybral pevne, ten nechce, aby mu
 * to o polnoci preplo. Vracia funkciu na odhlásenie.
 */
export function sledujSystem(dajVolbu: () => Motiv): () => void {
  try {
    if (typeof matchMedia !== "function") return () => {};
    const dotaz = matchMedia("(prefers-color-scheme: dark)");
    const reakcia = () => {
      if (dajVolbu() === "system") nasadMotiv("system");
    };
    dotaz.addEventListener("change", reakcia);
    return () => dotaz.removeEventListener("change", reakcia);
  } catch {
    return () => {};
  }
}

/**
 * Skript do hlavičky stránky.
 *
 * Beží pred prvým vykreslením, takže tmavý režim nezačne bielym bliknutím.
 * Je zámerne krátky a bez závislostí — do `<head>` sa nedá dostať nič, čo by
 * sa muselo najprv stiahnuť.
 */
export const SKRIPT_DO_HLAVICKY = `(function(){try{
var v=localStorage.getItem(${JSON.stringify(KLUC_MOTIVU)})||${JSON.stringify(VYCHODZI)};
var t=v==="tmavy"||(v==="system"&&(new RegExp(${JSON.stringify(VEREJNY_WEB_ZDROJ)}).test(location.pathname)||matchMedia("(prefers-color-scheme: dark)").matches));
var k=document.documentElement;
k.classList.toggle("dark",t);k.style.colorScheme=t?"dark":"light";
}catch(e){}})();`;
