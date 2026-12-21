/**
 * Názov banky podľa IBAN — kód banky je v slovenskom aj českom IBAN na
 * pozíciách 5–8. Pri multibankingu (účet v ČSOB pripojený cez Tatra banku)
 * je to jediný spoľahlivý zdroj, lebo pripojenie hovorí len o sprostredkovateľovi.
 */
const SK: Record<string, string> = {
  "0200": "Všeobecná úverová banka, a.s.",
  "0720": "Národná banka Slovenska",
  "0900": "Slovenská sporiteľňa, a.s.",
  "1100": "Tatra banka, a.s.",
  "1111": "UniCredit Bank Czech Republic and Slovakia, a.s.",
  "3000": "Slovenská záručná a rozvojová banka, a.s.",
  "3100": "365.bank, a.s.",
  "5200": "OTP Banka Slovensko, a.s.",
  "5600": "Prima banka Slovensko, a.s.",
  "6500": "365.bank, a.s.",
  "7300": "ING Bank N.V.",
  "7500": "Československá obchodná banka, a.s.",
  "7930": "Wüstenrot stavebná sporiteľňa, a.s.",
  "8050": "Commerzbank AG",
  "8120": "Privatbanka, a.s.",
  "8180": "Štátna pokladnica",
  "8320": "J&T BANKA, a.s.",
  "8330": "Fio banka, a.s.",
  "8360": "mBank S.A.",
  "8420": "BKS Bank AG",
};

const CZ: Record<string, string> = {
  "0100": "Komerční banka, a.s.",
  "0300": "Československá obchodní banka, a.s.",
  "0600": "MONETA Money Bank, a.s.",
  "0710": "Česká národní banka",
  "0800": "Česká spořitelna, a.s.",
  "2010": "Fio banka, a.s.",
  "2250": "Banka CREDITAS a.s.",
  "2700": "UniCredit Bank Czech Republic and Slovakia, a.s.",
  "3030": "Air Bank a.s.",
  "3500": "ING Bank N.V.",
  "5500": "Raiffeisenbank a.s.",
  "6210": "mBank S.A.",
};

/** Poskytovateľ pripojenia, keď sa banka z IBAN určiť nedá (Wise, Revolut…). */
const POSKYTOVATELIA: Record<string, string> = {
  tatrabanka: "Tatra banka, a.s.",
  wise: "Wise",
  revolut: "Revolut",
  fio: "Fio banka, a.s.",
  wallester: "Wallester",
};

export function nazovBanky(
  iban: string | null | undefined,
  provider?: string | null,
): string | null {
  const i = String(iban ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  const kod = i.slice(4, 8);
  if (i.startsWith("SK") && SK[kod]) return SK[kod];
  if (i.startsWith("CZ") && CZ[kod]) return CZ[kod];
  return (provider && POSKYTOVATELIA[provider]) || null;
}

/*
  Krátky názov banky na zobrazenie pri účte (zoznam výpisov) — podľa
  číselníka identifikačných kódov NBS (verzia 227, 2. 11. 2026) a ČNB.
  Zámerne samostatne od `nazovBanky`: tá plní bank_name, PDF aj API a má
  ešte staré názvy (3100/6500 „365.bank“, 8120 „Privatbanka“).
  Kódy po zlúčení bánk (5200 OTP, 6500 365.bank, 8170 ČSOB SS) ostávajú,
  lebo staré IBAN-y na účtoch ešte žijú.
*/
const SK_KRATKO: Record<string, string> = {
  "0200": "VÚB banka",
  "0720": "Národná banka Slovenska",
  "0900": "Slovenská sporiteľňa",
  "1100": "Tatra banka",
  "1111": "UniCredit Bank",
  "3000": "SZRB",
  "3100": "Prima banka",
  "5200": "ČSOB",
  "5600": "Prima banka",
  "5900": "Prvá stavebná sporiteľňa",
  "6500": "ČSOB",
  "7300": "ING Bank",
  "7500": "ČSOB",
  "7930": "Wüstenrot",
  "8050": "Commerzbank",
  "8100": "Komerční banka",
  "8120": "Penta Bank",
  "8130": "Citibank",
  "8160": "Eximbanka SR",
  "8170": "ČSOB stavebná sporiteľňa",
  "8180": "Štátna pokladnica",
  "8320": "J&T Banka",
  "8330": "Fio banka",
  "8360": "mBank",
  "8370": "Oberbank",
  "8420": "BKS Bank",
  "8450": "PKO BP",
  "9952": "Trust Pay",
};

const CZ_KRATKO: Record<string, string> = {
  "0100": "Komerční banka",
  "0300": "ČSOB",
  "0600": "MONETA Money Bank",
  "0710": "Česká národní banka",
  "0800": "Česká spořitelna",
  "2010": "Fio banka",
  "2250": "Banka CREDITAS",
  "2700": "UniCredit Bank",
  "3030": "Air Bank",
  "3500": "ING Bank",
  "5500": "Raiffeisenbank",
  "6210": "mBank",
};

const POSKYTOVATELIA_KRATKO: Record<string, string> = {
  tatrabanka: "Tatra banka",
  wise: "Wise",
  revolut: "Revolut",
  fio: "Fio banka",
  wallester: "Wallester",
};

/**
 * Krátky názov banky („Tatra banka“, „UniCredit Bank“) z kódu v SK/CZ IBAN-e.
 * Poskytovateľ pripojenia (Wise, Revolut…) rozhoduje len vtedy, keď IBAN nie
 * je slovenský ani český — pri multibankingu (ČSOB cez Tatra banku) by inak
 * klamal. Neznámy kód banky → null (nič sa nezobrazí).
 */
export function kratkyNazovBanky(
  iban: string | null | undefined,
  provider?: string | null,
): string | null {
  const i = String(iban ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  const krajina = i.slice(0, 2);
  if (krajina === "SK" || krajina === "CZ") {
    if (!/^\d{4}$/.test(i.slice(4, 8))) return null;
    return (krajina === "SK" ? SK_KRATKO : CZ_KRATKO)[i.slice(4, 8)] ?? null;
  }
  return (provider && POSKYTOVATELIA_KRATKO[provider]) || null;
}
