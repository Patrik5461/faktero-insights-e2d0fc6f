/**
 * Lightweight analytics event tracker.
 * Pushes events to window.dataLayer for future GTM / Plausible / PostHog wiring.
 * No-op safe on server and when no analytics provider is installed.
 */
export type TrackEvent =
  | "registration_click"
  | "pricing_click"
  | "api_docs_click"
  | "contact_click"
  | "trial_start"
  | "faq_open"
  | "floating_cta_click"
  | "faktura_zadarmo_click"
  /** Dokončená registrácia (účet založený) — konverzia pre Google Ads/GA4. */
  | "sign_up"
  /** Zaplatené predplatné (overené v histórii platieb, nie len návrat z brány). */
  | "purchase";

export function track(event: TrackEvent, props?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    const w = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event, ...(props ?? {}) });
    // Konverzie Google Ads priamo cez gtag (send_to z gtm.ts).
    if ((event === "sign_up" || event === "purchase") && typeof (w as any).gtag === "function") {
      const sendTo = event === "sign_up" ? "AW-18407766345/zHYpCKDZ8ssdEMnywMlE" : "AW-18407766345/8a6YCKPZ8ssdEMnywMlE";
      (w as any).gtag("event", "conversion", {
        send_to: sendTo,
        ...(props?.value != null ? { value: props.value, currency: props.currency ?? "EUR" } : {}),
        ...(props?.transaction_id ? { transaction_id: props.transaction_id } : {}),
      });
    }
  } catch {
    /* swallow */
  }
}

/**
 * Zaplatené platby predplatného, ktoré ešte neboli nahlásené ako `purchase`.
 * Hlási sa len platba so stavom PAID zaplatená v posledných 2 hodinách a každá
 * len raz (id v localStorage) — obnovenie stránky ani druhá karta ju nezapočíta
 * dvakrát; transaction_id navyše odfiltruje duplicitu aj v Google Ads.
 */
export function nahlasZaplatenePlatby(
  platby: { id: string; status?: string | null; paid_at?: string | null; amount_cents?: number | null; currency?: string | null; plan_slug?: string | null }[],
  teraz = Date.now(),
): number {
  if (typeof window === "undefined") return 0;
  let nahlasene: string[] = [];
  try {
    nahlasene = JSON.parse(localStorage.getItem("faktero.nahlasene_platby") || "[]");
  } catch {
    nahlasene = [];
  }
  let pocet = 0;
  for (const p of platby) {
    if (String(p.status ?? "").toUpperCase() !== "PAID" || !p.paid_at) continue;
    if (teraz - Date.parse(p.paid_at) > 2 * 60 * 60 * 1000) continue;
    if (nahlasene.includes(p.id)) continue;
    track("purchase", {
      transaction_id: p.id,
      value: Math.round(Number(p.amount_cents ?? 0)) / 100,
      currency: String(p.currency || "EUR").toUpperCase(),
      items: [{ item_id: p.plan_slug ?? "predplatne", item_name: p.plan_slug ?? "Predplatné", quantity: 1 }],
    });
    nahlasene.push(p.id);
    pocet++;
  }
  try {
    localStorage.setItem("faktero.nahlasene_platby", JSON.stringify(nahlasene.slice(-50)));
  } catch {
    /* bez úložiska môže prísť duplicita — Google ju odfiltruje podľa transaction_id */
  }
  return pocet;
}
