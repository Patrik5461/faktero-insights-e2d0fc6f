/** Výsledok žiadosti o migračný kód na odchod k inému poskytovateľovi (zdieľané s klientom). */
export type VysledokMigracnehoKodu =
  | { stav: "vydany"; kod: string; operaciaId: string; operaciaStav: string }
  | { stav: "pripravuje_sa"; operaciaId: string; operaciaStav: string }
  | {
      stav: "zamietnuty" | "na_kontrole" | "uvolneny" | "nedostupny";
      operaciaId: string | null;
      operaciaStav: string | null;
      /** Text chyby od ePoštáka (bez kódu), ak ho poslal. */
      detail: string | null;
    };
