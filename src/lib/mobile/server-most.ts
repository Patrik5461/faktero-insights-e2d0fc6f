/**
 * Most na server — verzia pre web.
 *
 * Na webe je operácia obyčajná serverová funkcia, takže sa len nájde v zozname
 * a odovzdá TanStacku. V zabalenej appke sa tento súbor nahradí za
 * `server-most.mobile.ts` (alias vo `vite.config.mobile.ts`), aby sa serverové
 * jadro do balíčka vôbec nedostalo.
 */
import { useServerFn } from "@tanstack/react-start";
import { nacitajBlocekFn } from "@/lib/faktero/blocek.functions";
import { createExpenseFn, findExpenseDuplicateFn, predvolbySkenuFn } from "@/lib/faktero/expenses.functions";
import { nahrajPrijatuFakturuFn } from "@/lib/faktero/prijata-nahratie.functions";
import { bankaPrehladFn } from "@/lib/faktero/mobil-banka.functions";
import { syncBankTransactions } from "@/lib/faktero/tatrabanka.functions";
import { oznacPohybFn } from "@/lib/faktero/pohyb-vybavenie.functions";
import { vystaveneFakturyFn } from "@/lib/faktero/mobil-faktura.functions";
import { generateInvoicePdf } from "@/lib/faktero/pdf.functions";
import { sendInvoiceEmailFn } from "@/lib/faktero/email.functions";
import {
  kontrolaDatumuVystaveniaFn,
  zmenDatumVystaveniaNaDnesFn,
} from "@/lib/faktero/datum-vystavenia.functions";
import { bulkMarkPaidFn } from "@/lib/faktero/invoice-bulk.functions";
import { sendReminderFn } from "@/lib/faktero/reminders.functions";
import {
  listExpensesFn,
  updateExpenseFn,
  deleteExpenseFn,
  getExpenseFileUrlFn,
} from "@/lib/faktero/expenses.functions";
import {
  podkladyFakturyFn,
  poslednaFakturaFn,
  stornujFakturuAppkyFn,
  oznacNeuhradenuAppkyFn,
  oznacOdoslanuInakAppkyFn,
} from "@/lib/faktero/mobil-faktura.functions";
import { vystavFakturuFn } from "@/lib/faktero/faktura-vystavenie.functions";
import { vystavPonukuFn, ponukyZoznamFn } from "@/lib/faktero/ponuka-vystavenie.functions";
import { generateQuotePdf } from "@/lib/faktero/quote-pdf.functions";
import { sendQuoteEmailFn } from "@/lib/faktero/quote-email.functions";
import { convertQuoteToInvoice } from "@/lib/faktero/quote.functions";
import { rezervujCislaFn, uvolniCislaFn } from "@/lib/faktero/cisla-rezervacia.functions";
import { getPriceContext } from "@/lib/faktero/ceny.functions";
import { lookupCompanyByIcoFn } from "@/lib/faktero/company-lookup.functions";
import { presunDokladDoPrijatychFn } from "@/lib/faktero/doklad-presun.functions";
import {
  stavZrusenieUctuFn,
  poziadajOZrusenieUctuFn,
  odvolajZrusenieUctuFn,
} from "@/lib/faktero/ucet-zrusenie.functions";
import { posliSpatnuVazbu } from "@/lib/faktero/spatna-vazba.functions";
import { nahrajPrilohuPodporyFn } from "@/lib/faktero/podpora-prilohy.functions";
import { recordLegalAcceptance } from "@/lib/legal.functions";
import {
  navrhniParovanieDokladov,
  potvrdParovanieDokladu,
  uhradyDokladov,
  zrusParovanieDokladu,
} from "@/lib/faktero/doklad-parovanie.functions";
import { ulozOstatnyZAppkyFn } from "@/lib/faktero/ostatne-doklady.functions";
import {
  nahrajNespracovaneFn,
  detailNespracovanehoFn,
  vytvorZNespracovanehoFn,
} from "@/lib/faktero/nespracovane.functions";
import {
  prilohyFakturyFn,
  nahrajPrilohuFn,
  odkazNaPrilohuFn,
  zmazPrilohuFn,
} from "@/lib/faktero/faktura-prilohy.functions";
import { nastavenieRegistracieFn, registrujUcetFn } from "@/lib/faktero/registracia.functions";
import { vymenParovanieFn } from "@/lib/faktero/parovanie-zariadenia.functions";
import {
  pozviUctovnikaEfakturyFn,
  stavOznamuEfakturyFn,
  zaznamenajOznamEfakturyFn,
} from "@/lib/faktero/efaktura-oznam.functions";
import { pripravOdoslanieEfakturyFn } from "@/lib/faktero/efaktura/mobil-odoslanie.functions";
import {
  posliEfakturuFn,
  listPrijateEfakturyFn,
  nahladPrijatejEfakturyFn,
  zaevidujPrijatuEfakturuFn,
} from "@/lib/faktero/efaktura/efaktura.functions";
import { jeOdoslaniePovoleneFn } from "@/lib/faktero/vystup.functions";
import type { Operacia } from "./operacie";

/** Jediné miesto, kde sa kľúč operácie stretáva so serverovou funkciou. */
export const SERVEROVE_FUNKCIE: Record<Operacia, any> = {
  "blocek-precitaj": nacitajBlocekFn,
  "vydavok-uloz": createExpenseFn,
  "sken-predvolby": predvolbySkenuFn,
  "prijata-zaloha-uloz": nahrajPrijatuFakturuFn,
  "vydavok-duplikat": findExpenseDuplicateFn,
  "ostatny-uloz": ulozOstatnyZAppkyFn,
  "sken-nahraj": nahrajNespracovaneFn,
  "sken-stav": detailNespracovanehoFn,
  "sken-vytvor": vytvorZNespracovanehoFn,
  "banka-prehlad": bankaPrehladFn,
  "banka-stiahni": syncBankTransactions,
  "pohyb-oznac": oznacPohybFn,
  "faktury-zoznam": vystaveneFakturyFn,
  "faktura-pdf": generateInvoicePdf,
  "faktura-email": sendInvoiceEmailFn,
  "faktura-datum-kontrola": kontrolaDatumuVystaveniaFn,
  "faktura-datum-na-dnes": zmenDatumVystaveniaNaDnesFn,
  "faktury-uhradene": bulkMarkPaidFn,
  "faktura-storno": stornujFakturuAppkyFn,
  "faktura-neuhradena": oznacNeuhradenuAppkyFn,
  "faktura-odoslana-inak": oznacOdoslanuInakAppkyFn,
  "faktura-upomienka": sendReminderFn,
  "vydavky-zoznam": listExpensesFn,
  "vydavok-uprav": updateExpenseFn,
  "vydavok-zmaz": deleteExpenseFn,
  "vydavok-subor": getExpenseFileUrlFn,
  "faktura-podklady": podkladyFakturyFn,
  "faktura-posledna": poslednaFakturaFn,
  "faktura-vystav": vystavFakturuFn,
  "ponuka-vystav": vystavPonukuFn,
  "ponuky-zoznam": ponukyZoznamFn,
  "ponuka-pdf": generateQuotePdf,
  "ponuka-email": sendQuoteEmailFn,
  "ponuka-na-fakturu": convertQuoteToInvoice,
  "cisla-rezervuj": rezervujCislaFn,
  "cisla-uvolni": uvolniCislaFn,
  "cennik-kontext": getPriceContext,
  "firma-podla-ica": lookupCompanyByIcoFn,
  "doklad-presun": presunDokladDoPrijatychFn,
  "ucet-stav-zrusenia": stavZrusenieUctuFn,
  "ucet-poziadaj-o-zrusenie": poziadajOZrusenieUctuFn,
  "ucet-odvolaj-zrusenie": odvolajZrusenieUctuFn,
  "spatna-vazba": posliSpatnuVazbu,
  "podpora-priloha-nahraj": nahrajPrilohuPodporyFn,
  "pravne-suhlasy": recordLegalAcceptance,
  "doklady-navrhy-parovania": navrhniParovanieDokladov,
  "doklad-sparuj": potvrdParovanieDokladu,
  "doklad-zrus-parovanie": zrusParovanieDokladu,
  "doklady-uhrady": uhradyDokladov,
  "prilohy-zoznam": prilohyFakturyFn,
  "priloha-nahraj": nahrajPrilohuFn,
  "priloha-odkaz": odkazNaPrilohuFn,
  "priloha-zmaz": zmazPrilohuFn,
  registracia: registrujUcetFn,
  "registracia-nastavenie": nastavenieRegistracieFn,
  "parovanie-vymen": vymenParovanieFn,
  "efaktura-oznam-stav": stavOznamuEfakturyFn,
  "efaktura-oznam-akcia": zaznamenajOznamEfakturyFn,
  "efaktura-pozvi-uctovnika": pozviUctovnikaEfakturyFn,
  // Odoslanie eFaktúry z appky (apka-efaktura-odoslanie).
  "efaktura-priprav": pripravOdoslanieEfakturyFn,
  "efaktura-posli": posliEfakturuFn,
  "efaktury-prijate-zoznam": listPrijateEfakturyFn,
  "efaktura-prijata-nahlad": nahladPrijatejEfakturyFn,
  "efaktura-prijata-zaeviduj": zaevidujPrijatuEfakturuFn,
  "vystup-povoleny": jeOdoslaniePovoleneFn,
};

export function useOperacia<T = any>(kluc: Operacia): (vstup: { data: any }) => Promise<T> {
  return useServerFn(SERVEROVE_FUNKCIE[kluc]) as any;
}
