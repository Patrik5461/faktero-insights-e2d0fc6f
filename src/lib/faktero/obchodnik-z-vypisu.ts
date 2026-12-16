/*
  Obchodník pri platbe kartou z mesačného výpisu Tatra banky (camt.053).

  Rozhranie banky pri platbe kartou vráti len „EUR NÁKUP POS“ — kde sa
  platilo, nepovie. Mesačný XML výpis to má v `RltdPties/TradgPty/Nm`
  (napr. „Hetzner Online GmbH“). Podľa `NtryRef` (= transaction_reference
  pohybu) sa obchodník doplní ako protistrana a text pohybu do Pohody
  potom znie „Hetzner Online GmbH – EUR NÁKUP POS“ (Jarmila 16. 12. 2026).
*/

export type ObchodnikPlatby = { referencia: string; obchodnik: string };

const dekoduj = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();

/** Obchodníci platieb kartou z camt.053 — len záznamy, ktoré majú TradgPty. */
export function obchodniciZVypisu(xml: string): ObchodnikPlatby[] {
  const out: ObchodnikPlatby[] = [];
  for (const ntry of String(xml ?? "").match(/<Ntry>[\s\S]*?<\/Ntry>/g) ?? []) {
    const ref = /<NtryRef>([^<]+)<\/NtryRef>/.exec(ntry)?.[1]?.trim();
    const meno = /<TradgPty>\s*<Nm>([^<]+)<\/Nm>/.exec(ntry)?.[1];
    if (ref && meno && dekoduj(meno)) out.push({ referencia: ref, obchodnik: dekoduj(meno).slice(0, 140) });
  }
  return out;
}

/** Doplní protistranu pohybom účtu, ktoré ju nemajú. Vráti počet doplnených. */
export async function doplnObchodnikovZVypisu(
  db: any,
  bankAccountId: string,
  xml: string,
): Promise<number> {
  let n = 0;
  for (const o of obchodniciZVypisu(xml)) {
    const { data } = await db
      .from("bank_transactions")
      .update({ counterparty: o.obchodnik })
      .eq("bank_account_id", bankAccountId)
      .eq("transaction_reference", o.referencia)
      .is("counterparty", null)
      .select("id");
    n += (data ?? []).length;
  }
  return n;
}
