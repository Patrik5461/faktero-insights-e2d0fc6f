import { potvrd } from "@/lib/potvrdenie";

/*
  Hromadné odoslanie faktúr so starším dátumom vystavenia (faktúry, zálohové).

  Od 1. 12. 2026 sa neblokuje: najprv ponúkne zmenu dátumu na dnes, a keď ju
  človek odmietne, opýta sa, či poslať s pôvodnými dátumami (faktúry za
  minulý mesiac). Faktúry, ktorým sa dátum zmeniť nedá (zámok, export), idú
  vždy s pôvodným dátumom — po tom istom potvrdení.
*/

type T = (k: string, p?: Record<string, unknown>) => string;

export type RozhodnutieDatumov = {
  /** Zmeniť dátum vystavenia na dnes pred odoslaním. */
  menit: Set<string>;
  /** Odoslať s pôvodným dátumom (server dostane `potvrdeny_stary_datum`). */
  ponechat: Set<string>;
};

export async function rozhodniOStarychDatumoch(
  kontroly: Record<string, { treba?: boolean; mozno?: boolean } | undefined>,
  ids: string[],
  t: T,
): Promise<RozhodnutieDatumov | null> {
  const stare = ids.filter((id) => kontroly[id]?.treba);
  const zmenitelne = stare.filter((id) => kontroly[id]?.mozno);
  const nemenitelne = stare.filter((id) => !kontroly[id]?.mozno);
  if (!stare.length) return { menit: new Set(), ponechat: new Set() };

  const uvod = t(
    "Faktúry so starším dátumom vystavenia: {n}. Faktúra sa odosiela dnes — dátum vystavenia by mal byť aktuálny.",
    { n: stare.length },
  );

  if (zmenitelne.length) {
    const riadky = [
      uvod,
      t(
        "Dátum vystavenia sa zmení na dnes pri {n} z nich, splatnosť sa posunie o rovnaký počet dní a dátum dodania ostáva.",
        { n: zmenitelne.length },
      ),
      nemenitelne.length
        ? t(
            "Faktúry, ktorým sa dátum zmeniť nedá (uzamknuté obdobie alebo export do účtovníctva): {n}. Odošlú sa s pôvodným dátumom.",
            { n: nemenitelne.length },
          )
        : "",
    ].filter(Boolean);
    const zmenit = await potvrd(riadky.join("\n"), {
      potvrdit: t("Zmeniť dátum vystavenia na dnes a odoslať"),
      zrusit: t("Ponechať pôvodné dátumy"),
      nebezpecne: false,
    });
    if (zmenit) return { menit: new Set(zmenitelne), ponechat: new Set(nemenitelne) };
  }

  const ponechat = await potvrd(
    [
      zmenitelne.length ? "" : uvod,
      t("Odoslať {n} faktúr s pôvodným dátumom vystavenia? Napríklad faktúry za minulý mesiac.", {
        n: stare.length,
      }),
    ]
      .filter(Boolean)
      .join("\n"),
    { potvrdit: t("Odoslať s pôvodnými dátumami"), zrusit: t("Zrušiť"), nebezpecne: false },
  );
  if (!ponechat) return null;
  return { menit: new Set(), ponechat: new Set(stare) };
}
