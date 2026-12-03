import { createFileRoute, Link } from "@tanstack/react-router";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { CreditCard, QrCode } from "lucide-react";
import { Callout, Card, IconBadge, PageHero, Prose } from "@/components/landing/web";

/**
 * Stránka ostáva kvôli uloženým odkazom, ale hovorí to, čo dnes platí.
 *
 * Pôvodne to bol návod, ako si firma pripojí vlastný GoPay účet a dá zákazníkom
 * tlačidlo „Zaplatiť online". Tá funkcia sa stiahla (2026-08-11) skôr, než ju
 * niekto použil — pod spoločnou doménou by na ňu poskytovateľ potreboval
 * platformovú zmluvu. Návod ostal a ďalej sľuboval niečo, čo v aplikácii nie
 * je; to je horšie než prázdna stránka, preto je tu rovné vysvetlenie a
 * `noindex`, nech to vyhľadávače neponúkajú ako funkciu.
 */
export const Route = createFileRoute("/docs/online-platby/gopay")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      meta: [
        { title: preloz(j, "Online platby — Faktero") },
        {
          name: "description",
          content: preloz(
            j,
            "Platby kartou pre zákazníkov firmy Faktero neponúka. Faktúra nesie QR platbu prevodom a úhrady sa párujú z banky.",
          ),
        },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: Stranka,
});

function Stranka() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        align="left"
        size="md"
        eyebrow={t("Dokumentácia · Úhrady")}
        title={t("Online platby")}
        containerClassName="max-w-[816px]"
        className="pb-8 md:pb-10"
      />
      <div className="lm-container max-w-[816px] space-y-4 pb-20 md:pb-28">
        <Callout
          tone="amber"
          icon={CreditCard}
          title={t("Platby kartou pre vašich zákazníkov neponúkame")}
        >
          {t(
            "Aby firma mohla prijímať platby kartou pod vlastným účtom, potrebuje poskytovateľ platobnej brány zmluvu, ktorá to na spoločnej doméne umožňuje. Kým ju nemáme, funkciu neponúkame — je to poctivejšie, než ju sľúbiť a nechať vás zlyhať pri prvom pokuse.",
          )}
        </Callout>

        <Card className="rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <IconBadge icon={QrCode} size="sm" />
            <div className="min-w-0">
              <h2 className="lm-plain text-lg font-semibold tracking-[-0.02em] text-lm-strong">
                {t("Ako teda dostanete peniaze")}
              </h2>
              <Prose size="sm" className="mt-2">
                <ul>
                  <li>
                    {t("Faktúra ide zákazníkovi s IBAN-om, variabilným symbolom a")}{" "}
                    <strong>{t("QR kódom na platbu prevodom")}</strong>{" "}
                    {t("— naskenuje ho v mobilnom bankovníctve.")}
                  </li>
                  <li>
                    {t("Keď platba príde,")} <strong>{t("párovanie úhrad z banky")}</strong>{" "}
                    {t("označí faktúru za uhradenú samo. Podrobne v")}{" "}
                    <Link to="/pomoc/banka">{t("manuáli k banke")}</Link>.
                  </li>
                </ul>
              </Prose>
            </div>
          </div>
        </Card>

        <Prose size="sm" className="px-1">
          <p className="text-lm-muted">
            {t("Platenie")} <Link to="/pomoc/predplatne">{t("predplatného za Faktero")}</Link>{" "}
            {t("sa tým nemení — to cez platobnú bránu funguje bežne.")}
          </p>
        </Prose>
      </div>
    </MarketingShell>
  );
}
