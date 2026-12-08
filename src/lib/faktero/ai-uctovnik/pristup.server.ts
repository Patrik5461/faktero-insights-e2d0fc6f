/*
  Serverová kontrola prístupu k AI účtovníkovi — volá sa v KAŽDEJ serverovej
  funkcii AI účtovníka (pravidlo v `pristup.ts`).

  `platform_admins` sa číta klientom prihláseného: RLS mu ukáže len vlastný
  riadok a politika `is_platform_admin()` + `mfa_ok()` drží aj povinné 2FA
  adminov — preto sa tu nečíta cez servisný kľúč.
*/
import {
  CHYBA_AI_UCTOVNIK,
  DENNY_STROP_OTAZOK_AI_UCTOVNIKA,
  povoleneFirmy,
  smieAiUctovnika,
} from "./pristup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Kontext = { supabase: any; userId: string };

/** Zistí, či prihlásený smie AI účtovníka v danej firme (bez výnimky). */
export async function maPristupAiUctovnika(ctx: Kontext, companyId: string): Promise<boolean> {
  const povolene = povoleneFirmy(process.env.AI_UCTOVNIK_FIRMY);
  // Firma mimo zoznamu — do DB netreba ísť vôbec.
  if (!povolene.includes(String(companyId ?? "").toLowerCase())) return false;
  const [admin, clen] = await Promise.all([
    ctx.supabase.from("platform_admins").select("role").eq("user_id", ctx.userId).maybeSingle(),
    ctx.supabase
      .from("company_users")
      .select("role")
      .eq("company_id", companyId)
      .eq("user_id", ctx.userId)
      .maybeSingle(),
  ]);
  return smieAiUctovnika({
    adminPlatformy: !admin.error && Boolean(admin.data),
    clenFirmy: !clen.error && Boolean(clen.data),
    companyId,
    povolene,
  });
}

/**
 * Hodí chybu, keď prihlásený nemá prístup. Okrem toho overí firmu tak ako
 * ostatné serverové funkcie (`overPristup` — členstvo, vlastný prístup k Dokladom).
 */
export async function overPristupAiUctovnika(ctx: Kontext, companyId: string): Promise<void> {
  if (!(await maPristupAiUctovnika(ctx, companyId))) throw new Error(CHYBA_AI_UCTOVNIK);
  const { overPristup } = await import("../over-pristup");
  await overPristup(ctx, companyId, { oblast: "doklady" });
}

/* Denný strop — poistka proti zacykleniu klienta; len v pamäti procesu. */
const pocty = new Map<string, { den: string; n: number }>();

export function zapocitajOtazku(userId: string, dnes: string): void {
  const z = pocty.get(userId);
  const n = z && z.den === dnes ? z.n : 0;
  if (n >= DENNY_STROP_OTAZOK_AI_UCTOVNIKA)
    throw new Error(`Denný limit ${DENNY_STROP_OTAZOK_AI_UCTOVNIKA} otázok je vyčerpaný.`);
  pocty.set(userId, { den: dnes, n: n + 1 });
}
