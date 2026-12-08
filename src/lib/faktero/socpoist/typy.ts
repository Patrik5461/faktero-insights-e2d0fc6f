/*
  Typy B2B API Sociálnej poisťovne — vygenerované z OpenAPI (components.schemas)
  skupín „Odvádzateľ poistného“ a „Register SZČO“ (esluzby.socpoist.sk/portal/v3/api-docs, stiahnuté 2026-12-08).
  Neupravovať ručne; generátor: python3 -I scripts/socpoist-typy.py src/lib/faktero/socpoist/typy.ts. Polia sú
  voliteľné a môžu byť null — API ich v praxi vynecháva.
*/
/* eslint-disable */

export type ObdobieDTO = {
  obdobieOd?: string | null;
  obdobieDo?: string | null;
  jePrijemZaPracu?: boolean | null;
  akyPrijem?: string | null;
  oznamenie?: OznamenieVzPocasDavkyDTO | null;
};

export type OznamenieNdDTO = {
  idDavkySp?: number | null;
  identifikatorOznamenia?: string | null;
  icz?: string | null;
  nazovOdvadzatela?: string | null;
  icpv?: string | null;
  idDokladuND?: string | null;
  idPripadu?: string | null;
  druhDavky?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  rodneCislo?: string | null;
  datumPodania?: string | null;
  typNd: string;
};

export type OznamenieNdSpatvzatieZiadostiDTO = OznamenieNdDTO & {
  poistenieCisloPoistenia?: string | null;
  poistenieNazovOdvadzatela?: string | null;
  poistenieTyp?: string | null;
  potvrdenieSpatvzatia?: boolean | null;
  poznamkaSpatvzatia?: string | null;
  typNd?: string | null;
};

export type OznamenieVzPocasDavkyDTO = OznamenieNdDTO & {
  mesiacRok?: number | null;
  typOznamenia?: "RIADNY" | "OPRAVNY" | null;
  obdobia?: ObdobieDTO[] | null;
  typNd?: string | null;
};

export type B2bGenericResponseObject = {
  responseData?: Record<string, unknown> | null;
  info: InfoDTO;
};

export type InfoDTO = {
  /** Http status kód */
  statusKod: number;
  /** Trvanie požiadavky v milisekundách */
  trvanieMs?: number | null;
  /** Prázdne v prípade úspešnej odpovede, v prípade chyby chybový error kód */
  errorKod?: string | null;
  /** Prázdne v prípade úspešnej odpovede, v prípade chyby chybový hláška */
  errorSprava?: string | null;
};

export type OznamenieDTO = {
  potvrdenieDpn?: number | null;
  druhDavky?: string | null;
  typOznamenia: string;
};

export type OznamenieNahradnyPrijemDTO = OznamenieDTO & {
  obdobieOd?: string | null;
  obdobieDo?: string | null;
  vyplatenaNahradaPrijmu?: boolean | null;
  typOznamenia?: string | null;
};

export type OznameniePozVykKdlrDTO = OznamenieDTO & {
  pozadujemeVykonat?: boolean | null;
  zdovodneniePodnetu?: string | null;
  typOznamenia?: string | null;
};

export type OznamenieVznikDpnDTO = OznamenieDTO & {
  ucetVyplaty?: string | null;
  ulicaVyplaty?: string | null;
  popisneCisloVyplaty?: string | null;
  orientacneCisloVyplaty?: string | null;
  mestoVyplaty?: string | null;
  pscVyplaty?: string | null;
  poznamkaVyplaty?: string | null;
  statVyplaty?: string | null;
  swiftKodBankyVyplaty?: string | null;
  nazovBankyVyplaty?: string | null;
  ulicaBankyVyplaty?: string | null;
  cisloBankyVyplaty?: string | null;
  pscBankyVyplaty?: string | null;
  obecBankyVyplaty?: string | null;
  statBankyVyplaty?: string | null;
  poslednyDenPrace?: string | null;
  sposobVyplatyMzdy?: "HOTOVOST" | "UCET" | "ZAHR_BANKOVY_UCET" | null;
  typOznamenia?: string | null;
};

export type B2bGenericResponseEpnOznamenieDTO = {
  responseData?: EpnOznamenieDTO | null;
  info: InfoDTO;
};

export type EpnOznamenieDTO = {
  datumPodania?: string | null;
  identifikatorOznamenia?: string | null;
};

export type B2bGenericResponseXmlImportResponseDTO = {
  responseData?: XmlImportResponseDTO | null;
  info: InfoDTO;
};

export type XmlImportResponseDTO = {
  chyby?: string[] | null;
  varovania?: string[] | null;
  pocetChyb?: number | null;
  imported?: boolean | null;
  cisloDokumentuEzu?: string | null;
};

export type B2bStringRequest = {
  requestData?: string | null;
};

export type B2bGenericResponseListString = {
  responseData?: string[] | null;
  info: InfoDTO;
};

export type B2bGenericResponseListOznamenieNdDTO = {
  responseData?: (OznamenieNdDTO | OznamenieNdSpatvzatieZiadostiDTO | OznamenieVzPocasDavkyDTO)[] | null;
  info: InfoDTO;
};

export type B2bGenericResponseOznamenieNdDTO = {
  responseData?: OznamenieNdDTO | OznamenieNdSpatvzatieZiadostiDTO | OznamenieVzPocasDavkyDTO | null;
  info: InfoDTO;
};

export type B2bGenericResponseListOznamenieKratkeDTO = {
  responseData?: OznamenieKratkeDTO[] | null;
  info: InfoDTO;
};

export type OznamenieKratkeDTO = {
  identifikatorOznamenia?: string | null;
  datumPodania?: string | null;
  identifikatorPn?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  rodneCislo?: string | null;
  typOznamenia?: "POZ_VYK_KDLR" | "POTVR_VZNIK_DPN" | "POTVR_NAHR_PRIJMU" | null;
};

export type B2bGenericResponseOznamenieResponseDTO = {
  responseData?: OznamenieResponseDTO | OznamenieNahradnyPrijemResponseDTO | OznameniePozVykKdlrResponseDTO | OznamenieVznikDpnResponseDTO | null;
  info: InfoDTO;
};

export type OznamenieNahradnyPrijemResponseDTO = OznamenieResponseDTO & {
  obdobieOd?: string | null;
  obdobieDo?: string | null;
  vyplatenaNahradaPrijmu?: boolean | null;
};

export type OznameniePozVykKdlrResponseDTO = OznamenieResponseDTO & {
  pozadujemeVykonat?: boolean | null;
  zdovodneniePodnetu?: string | null;
  typOznamenia?: string | null;
};

export type OznamenieResponseDTO = {
  identifikatorOznamenia?: string | null;
  datumPodania?: string | null;
  potvrdenieDpn?: number | null;
  identifikatorPn?: string | null;
  druhDavky?: string | null;
  typOznamenia?: "POZ_VYK_KDLR" | "POTVR_VZNIK_DPN" | "POTVR_NAHR_PRIJMU" | null;
};

export type OznamenieVznikDpnResponseDTO = OznamenieResponseDTO & {
  ucetVyplaty?: string | null;
  ulicaVyplaty?: string | null;
  popisneCisloVyplaty?: string | null;
  orientacneCisloVyplaty?: string | null;
  mestoVyplaty?: string | null;
  pscVyplaty?: string | null;
  poznamkaVyplaty?: string | null;
  statVyplaty?: string | null;
  swiftKodBankyVyplaty?: string | null;
  nazovBankyVyplaty?: string | null;
  ulicaBankyVyplaty?: string | null;
  cisloBankyVyplaty?: string | null;
  pscBankyVyplaty?: string | null;
  obecBankyVyplaty?: string | null;
  statBankyVyplaty?: string | null;
  poslednyDenPrace?: string | null;
  sposobVyplatyMzdy?: "HOTOVOST" | "UCET" | "ZAHR_BANKOVY_UCET" | null;
};

export type B2bGenericResponseEpnDetailDTO = {
  responseData?: EpnDetailDTO | null;
  info: InfoDTO;
};

export type EpnAdresaDTO = {
  krajina?: string | null;
  mesto?: string | null;
  ulica?: string | null;
  popisneCislo?: string | null;
  orientacneCislo?: string | null;
  psc?: string | null;
  telefon?: string | null;
  poschodie?: string | null;
  cisloBytu?: string | null;
  poznamka?: string | null;
};

export type EpnDetailDTO = {
  identifikatorPn?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  rodneCislo?: string | null;
  icpv?: string | null;
  typRoly?: string | null;
  dovodPn?: string | null;
  pozitieAlkoholu?: boolean | null;
  neschopnyPraceOd?: string | null;
  predpokladaneTrvanieDo?: string | null;
  schopnyPraceOd?: string | null;
  datumStorna?: string | null;
  pokracujucaEpn?: boolean | null;
  stav?: "Aktivna" | "Stornovana" | "Ukoncena" | null;
  pobytNaPn?: EpnAdresaDTO | null;
  kontrolaLiecebnehoRezimu?: KontrolaLiecbyDetailResponseDTO[] | null;
  udajeHistory?: HistoryResponseDTO[] | null;
};

export type HistoryResponseDTO = {
  udajNazov?: string | null;
  datumZmeny?: string | null;
  povodnaHodnota?: string | null;
  novaHodnota?: string | null;
};

export type KontrolaLiecbyDetailResponseDTO = {
  datumPorusenia?: string | null;
  porusenie?: boolean | null;
};

export type B2bGenericResponseExtendedEpnDetailResponseDTO = {
  responseData?: ExtendedEpnDetailResponseDTO | null;
  info: InfoDTO;
};

export type ExtendedEpnDetailResponseDTO = {
  identifikatorPn?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  rodneCislo?: string | null;
  icpv?: string | null;
  typRoly?: string | null;
  dovodPn?: string | null;
  pozitieAlkoholu?: boolean | null;
  neschopnyPraceOd?: string | null;
  predpokladaneTrvanieDo?: string | null;
  schopnyPraceOd?: string | null;
  datumStorna?: string | null;
  pokracujucaEpn?: boolean | null;
  stav?: "Aktivna" | "Stornovana" | "Ukoncena" | null;
  pobytNaPn?: EpnAdresaDTO | null;
  kontrolaLiecebnehoRezimu?: KontrolaLiecbyDetailResponseDTO[] | null;
  udajeHistory?: HistoryResponseDTO[] | null;
  oznamenia?: (OznamenieResponseDTO | OznamenieNahradnyPrijemResponseDTO | OznameniePozVykKdlrResponseDTO | OznamenieVznikDpnResponseDTO)[] | null;
};

export type B2bGenericResponseListPrehladMvVppDTO = {
  responseData?: PrehladMvVppDTO[] | null;
  info: InfoDTO;
};

export type PrehladMvVppDTO = {
  cislo_dokumentu_ezu?: string | null;
  stav_akceptovania?: number | null;
  stav_spracovania?: number | null;
  vstup?: number | null;
  typ?: string | null;
  datum_prijatia_ezu?: string | null;
  datum_akceptovania?: string | null;
};

export type B2bGenericResponseListLightCrRolaDTO = {
  responseData?: LightCrRolaDTO[] | null;
  info: InfoDTO;
};

export type LightCrRolaDTO = {
  icpIcz?: string | null;
  ico?: string | null;
  nazov?: string | null;
  pobocka?: string | null;
  class_name?: string | null;
  typ_roly?: string | null;
  datum_ukoncenia?: string | null;
  dovod_automat_ukonc?: string | null;
  text?: string | null;
  forma_zamestnavatela?: string | null;
  forma_zamestnavatela_txt?: string | null;
  datum_zaciatku?: string | null;
  formattedDatumZaciatku?: string | null;
  datum_ukonceniaStr?: string | null;
  formattedDatumUkoncenia?: string | null;
};

export type B2bGenericResponseListRegisterSearchPeriodInfoObjectDTO = {
  responseData?: RegisterSearchPeriodInfoObjectDTO[] | null;
  info: InfoDTO;
};

export type RegisterSearchPeriodInfoObjectDTO = {
  period?: string | null;
  numberPP?: number | null;
  numberNP?: number | null;
  numberD?: number | null;
};

export type B2bGenericResponseListPrehladRlfoDTO = {
  responseData?: PrehladRlfoDTO[] | null;
  info: InfoDTO;
};

export type PrehladRlfoDTO = {
  cislo_dokumentu_ezu?: string | null;
  cas_prijatia_ezu?: string | null;
  stav_akceptovania?: number | null;
  stav_spracovania?: number | null;
  user_prijatia_ezu?: string | null;
  owner?: string | null;
};

export type B2bGenericResponseListIcpvItemDTO = {
  responseData?: IcpvItemDTO[] | null;
  info: InfoDTO;
};

export type IcpvItemDTO = {
  id?: number | null;
  typ_roly?: string | null;
  datum_ukoncenia?: string | null;
  datum_zaciatku?: string | null;
  icz_rola_suvis?: string | null;
  kurzarbeit?: boolean | null;
  rodne_cislo?: string | null;
  icpv?: string | null;
};

export type B2bGenericResponseListPrehladEldpDTO = {
  responseData?: PrehladEldpDTO[] | null;
  info: InfoDTO;
};

export type PrehladEldpDTO = {
  cislo_dokumentu_ezu?: string | null;
  datum_vzniku_pp?: string | null;
  datum_zaniku_pp?: string | null;
  typ_eldp?: string | null;
  rodne_cislo?: string | null;
  datum_prijatia_ezu?: string | null;
  vstup?: number | null;
  stav_akceptovania?: number | null;
  stav_spracovania?: number | null;
  datum_spracovania?: string | null;
  owner?: string | null;
};

export type B2bGenericResponseListLightAbstractSPDocDTO = {
  responseData?: LightAbstractSPDocDTO[] | null;
  info: InfoDTO;
};

export type LightAbstractSPDocDTO = {
  cisloDokumentuEzu?: string | null;
  typVykazu?: string | null;
  vykazObdobie?: number | null;
  stavAkceptovania?: number | null;
  stavSpracovania?: number | null;
  verifyRegisterNumErrors?: number | null;
};

export type B2bGenericResponseVykazPoistnehoPrispevkovDBDTO = {
  responseData?: VykazPoistnehoPrispevkovDBDTO | null;
  info: InfoDTO;
};

export type LightEzuDokumentStatDTO = {
  id?: number | null;
  cislo_dokumentu_ezu?: string | null;
  typ_dokumentu?: string | null;
  kategoria?: number | null;
  typ_stat?: number | null;
  pocet?: number | null;
  popis?: string | null;
  ssn?: string | null;
  pobocka?: string | null;
  datum_vytvorenia?: string | null;
};

export type PJCPobockaDTO = {
  id?: number | null;
  kod2?: string | null;
  kod3?: string | null;
  nazov?: string | null;
  nazovUn?: string | null;
  obec?: string | null;
  orCislo?: string | null;
  psc?: string | null;
  supCislo?: string | null;
  ucetVub?: string | null;
  ucetSp?: string | null;
  idVoj?: string | null;
  xmlAdresar?: string | null;
  ulica?: string | null;
  nadradenaOrgZlozka?: PJCPobockaDTO | null;
  orgZlozkaSet?: PJCPobockaDTO[] | null;
  key?: Record<string, unknown> | null;
};

export type PobockaDTO = {
  kodPobocky?: string | null;
  pjcPobocka?: PJCPobockaDTO | null;
  enumerations?: Record<string, unknown>[] | null;
  pobockaPscObec?: string | null;
  pobockaKod3?: string | null;
  pobockaOrCislo?: string | null;
  pobockaUlica?: string | null;
  pobockaKod2?: string | null;
  pobockaNazov?: string | null;
  pobockaObec?: string | null;
  pobockaSupCislo?: string | null;
};

export type RiadokPrilohyVppDBDTO = {
  id?: number | null;
  ipNeplatiDB?: number | null;
  ipZec?: number | null;
  ipZel?: number | null;
  npZec?: number | null;
  npZel?: number | null;
  pocetDeti?: number | null;
  pocetKalDni?: number | null;
  poradoveCislo?: number | null;
  pvnZec?: number | null;
  pvnZel?: number | null;
  rodneCislo?: string | null;
  rozsahSp?: string | null;
  spZec?: number | null;
  spZel?: number | null;
  upZel?: number | null;
  vynimkaVz?: string | null;
  vzNp?: number | null;
  vzSpIpPvn?: number | null;
  vzUp?: number | null;
  vzIp?: number | null;
  vzPvn?: number | null;
  vzGp?: number | null;
  vzRfs?: number | null;
  gpZl?: number | null;
  rfsZl?: number | null;
  typZamestnanca?: string | null;
  subeh?: string | null;
  uuid?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  obdobie?: number | null;
  typPrijmu?: string | null;
  vzZecNp?: number | null;
  vzZecSp?: number | null;
  vzZecUp?: number | null;
  vzZecIp?: number | null;
  vzZecPvn?: number | null;
  vzZecGp?: number | null;
  vzZecRfs?: number | null;
  typRole?: number | null;
  typRoleExt?: number | null;
  poSkonceni?: boolean | null;
  pocDniStrajku?: number | null;
  pocetDniObdobia?: number | null;
  vylucDobyOd?: string | null;
  vylucDobyDo?: string | null;
  vylucDobyTrva?: boolean | null;
  vpp?: VykazPoistnehoPrispevkovDBDTO | null;
  vzZecOsp?: number | null;
  ospZec?: number | null;
  icpv?: string | null;
  podporaSkrPrac?: number | null;
  vzPodporaSkrPrac?: number | null;
  pocetHodin?: number | null;
  rcName?: string | null;
  nepravidelnyPrijem?: boolean | null;
  pravidelnyPrijem?: boolean | null;
  neplatneSkoncenyPracPomer?: boolean | null;
  obdobieStr?: string | null;
  typPrijmuOverriden?: string | null;
  upZec?: number | null;
  gpZec?: number | null;
  rfsZec?: number | null;
  npSubehHidden?: number | null;
  actualNpNeplati?: boolean | null;
  actualNpOprava?: boolean | null;
  actualSpNeplati?: boolean | null;
  actualSpOprava?: boolean | null;
  actualIpNeplati?: boolean | null;
  actualIpOprava?: boolean | null;
  actualPvnNeplati?: boolean | null;
  actualPvnOprava?: boolean | null;
  actualUpNeplati?: boolean | null;
  actualUpOprava?: boolean | null;
  actualGpNeplati?: boolean | null;
  actualGpOprava?: boolean | null;
  actualRfsNeplati?: boolean | null;
  actualRfsOprava?: boolean | null;
  npOprava?: boolean | null;
  upNeplati?: boolean | null;
  gpOprava?: boolean | null;
  upOprava?: boolean | null;
  gpNeplati?: boolean | null;
  rfsOprava?: boolean | null;
  ipOprava?: boolean | null;
  rfsNeplati?: boolean | null;
  pvnOprava?: boolean | null;
  spOprava?: boolean | null;
  dohoda?: boolean | null;
  spNeplati?: boolean | null;
  npNeplati?: boolean | null;
  pvnNeplati?: boolean | null;
  ipNeplati?: boolean | null;
  vzZecOspView?: string | null;
  ospZecView?: string | null;
  vylucDobyDoView?: string | null;
  vylucDobyOdView?: string | null;
  podporaSkrPracView?: string | null;
  vzPodporaSkrPracView?: string | null;
  poradoveCisloView?: string | null;
  rozsahSpView?: string | null;
  spippvnSubeh?: boolean | null;
  plati?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  npSubeh?: boolean | null;
  oprava?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  neplati?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  subehAno?: "NP" | "SPIPPVN" | null;
  subehNie?: "NP" | "SPIPPVN" | null;
  rfsZelRound?: number | null;
  rfsZel?: number | null;
  gpZelRound?: number | null;
  key?: Record<string, unknown> | null;
};

export type VykazPoistnehoPrispevkovDBDTO = {
  id?: number | null;
  cisloDokumentuEzu?: string | null;
  datumVyplnenia?: string | null;
  typDoc?: string | null;
  mail?: string | null;
  fax?: string | null;
  nazovZamestnavatela?: string | null;
  nazovZamestnavatelaUn?: string | null;
  ssn?: string | null;
  telefon?: string | null;
  typVykazu?: string | null;
  formularVyplnil?: string | null;
  psc?: string | null;
  orientacneCislo?: string | null;
  obec?: string | null;
  ulica?: string | null;
  supisneCislo?: string | null;
  stat?: string | null;
  nazovBanky?: string | null;
  kodBanky?: string | null;
  cisloUctu?: string | null;
  typIdentifikatora?: string | null;
  identifikator?: string | null;
  obdobie?: number | null;
  pocetZamNp?: number | null;
  npZamestnanec?: number | null;
  npZamestnavatel?: number | null;
  pocetZamSp?: number | null;
  spZamestnanec?: number | null;
  spZamestnavatel?: number | null;
  pocetZamIp?: number | null;
  ipZamestnanec?: number | null;
  ipZamestnavatel?: number | null;
  pocetZamPvn?: number | null;
  pvnZamestnanec?: number | null;
  pvnZamestnavatel?: number | null;
  pocetZamUp?: number | null;
  upZamestnavatel?: number | null;
  pocetZamGp?: number | null;
  gpZamestnavatel?: number | null;
  pocetZamRfs?: number | null;
  rfsZamestnavatel?: number | null;
  ospZamestnanec?: number | null;
  pocetZamOsp?: number | null;
  pocetZamPsp?: number | null;
  pspZamestnavatel?: number | null;
  poistneSpolu?: number | null;
  pocetZamNemocenske?: number | null;
  pocetDniNemocenske?: number | null;
  pocetPripadovNemocenske?: number | null;
  davkyNemocenske?: number | null;
  pocetZamOsetrovne?: number | null;
  pocetDniOsetrovne?: number | null;
  pocetPripadovOsetrovne?: number | null;
  davkyOsetrovne?: number | null;
  pocetZamMaterske?: number | null;
  pocetDniMaterske?: number | null;
  pocetPripadovMaterske?: number | null;
  davkyMaterske?: number | null;
  pocetZamVyrovnavaciaDavka?: number | null;
  pocetDniVyrovnavaciaDavka?: number | null;
  pocetPripadovVyrovnavaciaDavka?: number | null;
  davkyVyrovnavaciaDavka?: number | null;
  davkyNpSpolu?: number | null;
  rozdiel?: number | null;
  uuid?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  pobocka?: PobockaDTO | null;
  zipKod?: string | null;
  cisloVykazu?: string | null;
  riadokPrilohyVppList?: RiadokPrilohyVppDBDTO[] | null;
  datumPrijatiaSp?: string | null;
  denVyplaty?: string | null;
  foMeno?: string | null;
  foPriezvisko?: string | null;
  foTel?: string | null;
  foMail?: string | null;
  schema?: string | null;
  stats?: LightEzuDokumentStatDTO[] | null;
  upZamestnanec?: number | null;
  gpZamestnanec?: number | null;
  rfsZamestnanec?: number | null;
  typIdentifikatoraView?: string | null;
  ospZamestnanecView?: number | null;
  pspZamestnavatelView?: number | null;
  kodPobocky?: string | null;
  calculator?: Record<string, unknown> | null;
  obdobieView?: string | null;
  cisloUctuAKod?: string | null;
  key?: Record<string, unknown> | null;
};

export type B2bGenericResponseListPolozkaSaldokontaNGPolozkaDTO = {
  responseData?: PolozkaSaldokontaNGPolozkaDTO[] | null;
  info: InfoDTO;
};

export type PolozkaSaldokontaNGPolozkaDTO = {
  typPolozky?: string | null;
  doklad?: string | null;
  druh?: string | null;
  priznak?: string | null;
  datumSplatnostiUhrady?: string | null;
  suma?: number | null;
  obdobieStr?: string | null;
};

export type B2bGenericResponseListZamestnanecRegisterDTO = {
  responseData?: ZamestnanecRegisterDTO[] | null;
  info: InfoDTO;
};

export type ZamestnanecRegisterDTO = {
  id?: number | null;
  rc?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  type?: string | null;
  typPrijmu?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  ulica?: string | null;
  ulicaCislo?: string | null;
  obec?: string | null;
  psc?: string | null;
  typRoly?: string | null;
  priznakUkonceniaDohody?: string | null;
  idRolaSuvis?: number | null;
  rolaId?: number | null;
  childRoles?: ZamestnanecRegisterDTO[] | null;
  obecnyPolicajt?: boolean | null;
  icpv?: string | null;
  kurzarbeit?: boolean | null;
  pracovnyPomer?: boolean | null;
  statnozamestnaneckyPomer?: boolean | null;
  inyVztah?: boolean | null;
  kurzSavedDate?: string | null;
  validFromBefore01072018?: boolean | null;
  obecnyPolicajtView?: string | null;
  isKurzarbeitTrue?: boolean | null;
  formattedValidFrom?: string | null;
  formattedKurzSavedDate?: string | null;
  formattedValidTo?: string | null;
  adresa?: string | null;
  icpvObmedzene?: string | null;
  kurzarbeitView?: string | null;
  zmenitRolu?: boolean | null;
};

export type B2bGenericResponseListRegistracnyListFoDBDTO = {
  responseData?: RegistracnyListFoDBDTO[] | null;
  info: InfoDTO;
};

export type LightFyzickaOsobaDTO = {
  id?: number | null;
  ick?: string | null;
  rodneCislo?: string | null;
  meno?: string | null;
  prievisko?: string | null;
  titul?: string | null;
  rodnePriezvisko?: string | null;
  miestoNarodenia?: string | null;
  datumNarodenia?: string | null;
};

export type LightPrerusenieDTO = {
  id?: number | null;
  datumZaciatku?: string | null;
  datumUkoncenia?: string | null;
  dovodPrerusenia?: string | null;
};

export type LightRolaDTO = {
  id?: number | null;
  className?: string | null;
  typRoly?: string | null;
  kodPobocky?: string | null;
  datumZaciatku?: string | null;
  datumUkoncenia?: string | null;
  priznakZrusenia?: string | null;
  dohoda?: number | null;
  foId?: number | null;
  rodneCislo?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  period?: string | null;
};

export type LightVylucenieDTO = {
  id?: number | null;
  datumZaciatku?: string | null;
  datumUkoncenia?: string | null;
  dovodVylucenia?: string | null;
};

export type RegistracnyListFoDBDTO = {
  id?: number | null;
  casSpracovania?: string | null;
  cisloDavkyAis?: string | null;
  cisloDokumentuAis?: string | null;
  cisloDokumentuEzu?: string | null;
  datumNarodeniaDietata?: string | null;
  datumPrijatia?: string | null;
  datumUkonceniaPodnikania?: string | null;
  datumUplatneniaZmeny?: string | null;
  datumVystavenia?: string | null;
  datumVznikuPoistenia?: string | null;
  datumVznikuPrerusenia?: string | null;
  datumZaciatkuPodnikania?: string | null;
  datumZanikuPoistenia?: string | null;
  datumZruseniaPrihlasenia?: string | null;
  datumZanikuPrerusenia?: string | null;
  dovodPrerusenia?: number | null;
  datumZaciatkuMdRd?: string | null;
  datumUkonceniaMdRd?: string | null;
  datumZaciatkuMd?: string | null;
  datumUkonceniaMd?: string | null;
  datumZaciatkuRd?: string | null;
  datumUkonceniaRd?: string | null;
  vykonPraceVState?: string | null;
  identifikatorSzco?: string | null;
  identifikatorSzco2?: string | null;
  kodCinnosti?: number | null;
  pracovnyPomer?: number | null;
  ssnOdosielatela?: string | null;
  typFo?: string | null;
  typIdentifikatoraFo?: string | null;
  typFoStat?: number | null;
  typIdentifikatoraSzco?: string | null;
  typIdentifikatoraSzco2?: string | null;
  typRl?: string | null;
  typZamestnanca?: string | null;
  vystavil?: string | null;
  nazovBanky?: string | null;
  cisloUctu?: string | null;
  kodBanky?: string | null;
  okec?: string | null;
  dpVyskaVz?: number | null;
  dpDatumVzniku?: string | null;
  dpDatumZaniku?: string | null;
  npVyskaVz?: number | null;
  npDatumVzniku?: string | null;
  npDatumZaniku?: string | null;
  pvnVyskaVz?: number | null;
  pvnDatumVzniku?: string | null;
  pvnDatumZaniku?: string | null;
  rodnePriezvisko?: string | null;
  meno?: string | null;
  menoUn?: string | null;
  titulPred?: string | null;
  titulZa?: string | null;
  datumNarodenia?: string | null;
  ssnFo?: string | null;
  rodinnyStav?: number | null;
  miestoNarodenia?: string | null;
  identifikatorFo?: string | null;
  priezvisko?: string | null;
  priezviskoUn?: string | null;
  pohlavie?: number | null;
  ssnStatPrisl?: string | null;
  statnaPrislusnost?: string | null;
  typDochodku?: number | null;
  ipNeplatiOd?: string | null;
  npNeplatiOd?: string | null;
  trvalyPobytUlica?: string | null;
  trvalyPobytOrientacneCislo?: string | null;
  trvalyPobytSupisneCislo?: number | null;
  trvalyPobytObec?: string | null;
  trvalyPobytPsc?: string | null;
  trvalyPobytStat?: string | null;
  korespAdresaUlica?: string | null;
  korespAdresaOrientacneCislo?: string | null;
  korespAdresaSupisneCislo?: number | null;
  korespAdresaObec?: string | null;
  korespAdresaPsc?: string | null;
  korespAdresaStat?: string | null;
  korespAdresaTelefon?: string | null;
  korespAdresaFax?: string | null;
  korespAdresaEmail?: string | null;
  zelSsn?: string | null;
  zelIdentifikator?: string | null;
  zelTypIdentifikatora?: string | null;
  zelNazov?: string | null;
  zelIdentifikatorFo?: string | null;
  zelTypIdentifikatoraFo?: string | null;
  zelPriezvisko?: string | null;
  zelMeno?: string | null;
  zelTitulPred?: string | null;
  zelTitulZa?: string | null;
  zelUlica?: string | null;
  zelOrientacneCislo?: string | null;
  zelSupisneCislo?: number | null;
  zelObec?: string | null;
  zelPsc?: string | null;
  zelStat?: string | null;
  zelTelefon?: string | null;
  zelFax?: string | null;
  zelEmail?: string | null;
  uuid?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  pobocka?: PobockaDTO | null;
  predchadzajucePriezvisko?: string | null;
  typVdIvdDochodok?: number | null;
  vdIvdZaciatok?: string | null;
  datumVznikDp?: string | null;
  datumZanikDp?: string | null;
  dovodZmenyDP?: number | null;
  datumVznikPV?: string | null;
  stavSpracovania?: number | null;
  casSpracovaniaJvp?: string | null;
  datumVznikZanikDp?: string | null;
  zecPomer?: number | null;
  stavAkceptovania?: number | null;
  vystavilTelCislo?: string | null;
  vystavilEMail?: string | null;
  zam50ucast?: boolean | null;
  par7ods2?: boolean | null;
  obecPolicajt?: boolean | null;
  idStruktReg?: number | null;
  cisloRegistracieEzu?: string | null;
  datumPredReg?: string | null;
  typZamestnancaExt?: string | null;
  wsRFO?: number | null;
  wsRFORetVal?: number | null;
  cudzinecFo?: boolean | null;
  emailFo?: string | null;
  telefonFo?: string | null;
  statNarodenia?: string | null;
  icpv?: string | null;
  rcDietata?: string | null;
  menoDietata?: string | null;
  priezviskoDietata?: string | null;
  schema?: string | null;
  datumOznUplatnOop?: string | null;
  datumOznUkoncUplatnOop?: string | null;
  miestoVykonuPrace?: string | null;
  druhVykonavanejPrace?: string | null;
  rozsahPracovnehoCasu?: number | null;
  zam50ucastInt?: number | null;
  par7ods2Int?: number | null;
  obecPolicajtInt?: number | null;
  cudzinecFoInt?: number | null;
  stats?: LightEzuDokumentStatDTO[] | null;
  fos?: Record<string, unknown> | null;
  foRoles?: Record<string, unknown> | null;
  roleInterrupts?: Record<string, unknown> | null;
  roleExclusions?: Record<string, unknown> | null;
  stavAkceptovaniaView?: string | null;
  casSpracovaniaJvpView?: string | null;
  stavSpracovaniaView?: string | null;
  datumZaciatkuMdRdView?: string | null;
  datumZanikuPoisteniaView?: string | null;
  pobockaEnumerations?: Record<string, unknown>[] | null;
  typIdentifikatoraFoKod?: string | null;
  rodinnyStavViewPdf?: string | null;
  typDochodkuViewPdf?: string | null;
  pracovnyPomerView?: string | null;
  pracovnyPomerViewPdf?: string | null;
  datumNarodeniaDietataView?: string | null;
  typZamestnancaKod?: string | null;
  dpDatumVznikuView?: string | null;
  datumVznikuPoisteniaView?: string | null;
  datumZruseniaPrihlaseniaView?: string | null;
  datumUkonceniaMdRdView?: string | null;
  dovodPreruseniaView?: string | null;
  datumVznikuPreruseniaView?: string | null;
  pvnDatumVznikuView?: string | null;
  zruseniePrihlasenia?: boolean | null;
  datumNarodeniaView?: string | null;
  datumZanikuPreruseniaView?: string | null;
  npDatumVznikuView?: string | null;
  datumPrijatiaView?: string | null;
  datumZaciatkuPodnikaniaView?: string | null;
  pvnDatumZanikuView?: string | null;
  datumUkonceniaPodnikaniaView?: string | null;
  datumUplatneniaZmenyView?: string | null;
  npDatumZanikuView?: string | null;
  datumVystaveniaView?: string | null;
  dpDatumZanikuView?: string | null;
  typIdentifikatoraFoView?: string | null;
  dovodZmenyDPViewPdf?: string | null;
  typVdIvdDochodokView?: string | null;
  datumOznUplatnOopView?: string | null;
  formattedCreatedDate?: string | null;
  datumZaciatkuRdView?: string | null;
  formattedDatPredReg?: string | null;
  icpvPrehladDetail?: string | null;
  dovodZmenyDPView?: string | null;
  datumUkonceniaMdView?: string | null;
  typVdIvdDochodokViewPdf?: string | null;
  datumVznikPVView?: string | null;
  datumUkonceniaRdView?: string | null;
  formattedDatumCasPredReg?: string | null;
  datumOznUkoncUplatnOopView?: string | null;
  formattedDatumPredReg?: string | null;
  vdIvdZaciatokView?: string | null;
  datumZaciatkuMdView?: string | null;
  typZamestnancaKodView?: string | null;
  zelTypIdentifikatoraView?: string | null;
  obdobie?: string | null;
  kodPobocky?: string | null;
  cisloUctuAKod?: string | null;
  npVyskaVzView?: string | null;
  prerusenie?: boolean | null;
  rlZamestnanca?: boolean | null;
  rlSzco?: boolean | null;
  odhlaska?: boolean | null;
  zmena?: boolean | null;
  rlDpo?: boolean | null;
  rlFoStat?: boolean | null;
  prihlaska?: boolean | null;
  npNeplatiOdView?: string | null;
  dpVyskaVzView?: string | null;
  dp?: boolean | null;
  ipNeplatiOdView?: string | null;
  dohoda?: boolean | null;
  pvnVyskaVzView?: string | null;
  pohlavieView?: string | null;
  typDochodkuView?: string | null;
  rodinnyStavView?: string | null;
  icpvDoplnene?: string | null;
  key?: Record<string, unknown> | null;
};

export type B2bGenericResponseMesacnyVykazDBDTO = {
  responseData?: MesacnyVykazDBDTO | null;
  info: InfoDTO;
};

export type MesacnyVykazDBDTO = {
  id?: number | null;
  cisloDokumentuEzu?: string | null;
  datumVyplnenia?: string | null;
  typDoc?: string | null;
  mail?: string | null;
  fax?: string | null;
  nazovZamestnavatela?: string | null;
  nazovZamestnavatelaUn?: string | null;
  ssn?: string | null;
  telefon?: string | null;
  typVykazu?: string | null;
  formularVyplnil?: string | null;
  psc?: string | null;
  orientacneCislo?: string | null;
  obec?: string | null;
  ulica?: string | null;
  supisneCislo?: string | null;
  stat?: string | null;
  nazovBanky?: string | null;
  kodBanky?: string | null;
  cisloUctu?: string | null;
  typIdentifikatora?: string | null;
  identifikator?: string | null;
  obdobie?: number | null;
  pocetZamNp?: number | null;
  npZamestnanec?: number | null;
  npZamestnavatel?: number | null;
  pocetZamSp?: number | null;
  spZamestnanec?: number | null;
  spZamestnavatel?: number | null;
  pocetZamIp?: number | null;
  ipZamestnanec?: number | null;
  ipZamestnavatel?: number | null;
  pocetZamPvn?: number | null;
  pvnZamestnanec?: number | null;
  pvnZamestnavatel?: number | null;
  pocetZamUp?: number | null;
  upZamestnavatel?: number | null;
  pocetZamGp?: number | null;
  gpZamestnavatel?: number | null;
  pocetZamRfs?: number | null;
  rfsZamestnavatel?: number | null;
  pocetZamOsp?: number | null;
  ospZamestnanec?: number | null;
  pocetZamPsp?: number | null;
  pspZamestnavatel?: number | null;
  poistneSpolu?: number | null;
  pocetZamNemocenske?: number | null;
  pocetDniNemocenske?: number | null;
  pocetPripadovNemocenske?: number | null;
  davkyNemocenske?: number | null;
  pocetZamOsetrovne?: number | null;
  pocetDniOsetrovne?: number | null;
  pocetPripadovOsetrovne?: number | null;
  davkyOsetrovne?: number | null;
  pocetZamMaterske?: number | null;
  pocetDniMaterske?: number | null;
  pocetPripadovMaterske?: number | null;
  davkyMaterske?: number | null;
  pocetZamVyrovnavaciaDavka?: number | null;
  pocetDniVyrovnavaciaDavka?: number | null;
  pocetPripadovVyrovnavaciaDavka?: number | null;
  davkyVyrovnavaciaDavka?: number | null;
  davkyNpSpolu?: number | null;
  rozdiel?: number | null;
  uuid?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  pobocka?: PobockaDTO | null;
  zipKod?: string | null;
  riadokPrilohyMvList?: RiadokPrilohyMvDBDTO[] | null;
  datumPrijatiaSp?: string | null;
  denVyplaty?: string | null;
  foMeno?: string | null;
  foPriezvisko?: string | null;
  foTel?: string | null;
  foMail?: string | null;
  schema?: string | null;
  casAkceptovania?: string | null;
  datumAkceptovania?: string | null;
  knrType?: number | null;
  verifyRegisterDate?: string | null;
  registerCheckErrors?: string[][] | null;
  verifyRegisterNumErrors?: number | null;
  verifyRegisterNumErrorsPrimary?: number | null;
  stats?: LightEzuDokumentStatDTO[] | null;
  upZamestnanec?: number | null;
  gpZamestnanec?: number | null;
  rfsZamestnanec?: number | null;
  typIdentifikatoraView?: string | null;
  ospZamestnanecView?: number | null;
  pspZamestnavatelView?: number | null;
  kodPobocky?: string | null;
  calculator?: Record<string, unknown> | null;
  obdobieView?: string | null;
  cisloUctuAKod?: string | null;
  key?: Record<string, unknown> | null;
};

export type RiadokPrilohyMvDBDTO = {
  id?: number | null;
  ipNeplatiDB?: number | null;
  ipZec?: number | null;
  ipZel?: number | null;
  npZec?: number | null;
  npZel?: number | null;
  pocetDeti?: number | null;
  pocetKalDni?: number | null;
  pocetDniStrajku?: number | null;
  poradoveCislo?: number | null;
  pvnZec?: number | null;
  pvnZel?: number | null;
  rodneCislo?: string | null;
  rozsahSp?: string | null;
  spZec?: number | null;
  spZel?: number | null;
  upZel?: number | null;
  vynimkaVz?: string | null;
  vzNp?: number | null;
  vzSpIpPvn?: number | null;
  vzUp?: number | null;
  vzIp?: number | null;
  vzPvn?: number | null;
  vzGp?: number | null;
  vzRfs?: number | null;
  gpZl?: number | null;
  rfsZl?: number | null;
  typZamestnanca?: string | null;
  subeh?: string | null;
  uuid?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  vzZecNp?: number | null;
  vzZecSp?: number | null;
  vzZecUp?: number | null;
  vzZecIp?: number | null;
  vzZecPvn?: number | null;
  vzZecGp?: number | null;
  vzZecRfs?: number | null;
  typRole?: number | null;
  typRoleExt?: number | null;
  pocetDniObdobia?: number | null;
  vylucDobyOd?: string | null;
  vylucDobyDo?: string | null;
  vylucDobyTrva?: boolean | null;
  mv?: MesacnyVykazDBDTO | null;
  vzZecOsp?: number | null;
  ospZec?: number | null;
  icpv?: string | null;
  podporaSkrPrac?: number | null;
  vzPodporaSkrPrac?: number | null;
  pocetHodin?: number | null;
  rcName?: string | null;
  upZec?: number | null;
  gpZec?: number | null;
  rfsZec?: number | null;
  npSubehHidden?: number | null;
  actualNpNeplati?: boolean | null;
  actualNpOprava?: boolean | null;
  actualSpNeplati?: boolean | null;
  actualSpOprava?: boolean | null;
  actualIpNeplati?: boolean | null;
  actualIpOprava?: boolean | null;
  actualPvnNeplati?: boolean | null;
  actualPvnOprava?: boolean | null;
  actualUpNeplati?: boolean | null;
  actualUpOprava?: boolean | null;
  actualGpNeplati?: boolean | null;
  actualGpOprava?: boolean | null;
  actualRfsNeplati?: boolean | null;
  actualRfsOprava?: boolean | null;
  npOprava?: boolean | null;
  upNeplati?: boolean | null;
  gpOprava?: boolean | null;
  upOprava?: boolean | null;
  gpNeplati?: boolean | null;
  rfsOprava?: boolean | null;
  ipOprava?: boolean | null;
  rfsNeplati?: boolean | null;
  pvnOprava?: boolean | null;
  spOprava?: boolean | null;
  dohoda?: boolean | null;
  spNeplati?: boolean | null;
  npNeplati?: boolean | null;
  pvnNeplati?: boolean | null;
  ipNeplati?: boolean | null;
  vzZecOspView?: string | null;
  ospZecView?: string | null;
  vylucDobyDoView?: string | null;
  vylucDobyOdView?: string | null;
  podporaSkrPracView?: string | null;
  vzPodporaSkrPracView?: string | null;
  poradoveCisloView?: string | null;
  rozsahSpView?: string | null;
  spippvnSubeh?: boolean | null;
  plati?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  npSubeh?: boolean | null;
  oprava?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  neplati?: "NP" | "SP" | "IP" | "PVN" | "UP" | "GP" | "RFS" | null;
  subehAno?: "NP" | "SPIPPVN" | null;
  subehNie?: "NP" | "SPIPPVN" | null;
  rfsZelRound?: number | null;
  rfsZel?: number | null;
  gpZelRound?: number | null;
  key?: Record<string, unknown> | null;
};

export type B2bGenericResponseEvidListDochodPoisteniaDBDTO = {
  responseData?: EvidListDochodPoisteniaDBDTO | null;
  info: InfoDTO;
};

export type EvidListDochodPoisteniaDBDTO = {
  id?: number | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  uuid?: string | null;
  typELDP?: string | null;
  stavAkceptovania?: number | null;
  stavSpracovania?: number | null;
  vstupDocSP?: VstupDocSPDTO | null;
  gridCardSerialnumber?: number | null;
  gridPosition?: string | null;
  cisloDokumentuEzu?: string | null;
  datumPrijatia?: string | null;
  casPrijatia?: string | null;
  datumUlozenia?: string | null;
  eokZamestnavatel?: string | null;
  priezvisko?: string | null;
  meno?: string | null;
  titul?: string | null;
  rodnePriezvisko?: string | null;
  predoslePriezvisko?: string | null;
  miestoNarodenia?: string | null;
  datumNarodenia?: string | null;
  rodneCislo?: string | null;
  ulica?: string | null;
  orientacneCislo?: string | null;
  supisneCislo?: number | null;
  obec?: string | null;
  psc?: string | null;
  stat?: string | null;
  datumVznikuPP?: string | null;
  datumZanikuPP?: string | null;
  riadkyEldp?: RiadokEvidListDochodPoisteniaDBDTO[] | null;
  nazovZel?: string | null;
  identifikaciaTyp?: string | null;
  identifikacia?: string | null;
  ulicaZel?: string | null;
  orientacneCisloZel?: string | null;
  supisneCisloZel?: number | null;
  obecZel?: string | null;
  pscZel?: string | null;
  pobocka?: PobockaDTO | null;
  formularVyplnil?: string | null;
  datumOdoslania?: string | null;
  menoKontaktOsoba?: string | null;
  priezviskoKontaktOsoba?: string | null;
  email?: string | null;
  telefon?: string | null;
  datumPrenosu?: string | null;
  prenos?: number | null;
  eokSP?: string | null;
  errorsBlob?: EvidListDochodPoisteniaDBErrorsBlobDTO | null;
  warningsBlob?: EvidListDochodPoisteniaDBErrorsBlobDTO | null;
  errorsBlobAsByte?: string[][] | null;
  warningsBlobAsByte?: string[][] | null;
  ssn?: string | null;
  owner?: string | null;
  kontrolaNesuladBlob?: EvidListDochodPoisteniaDBErrorsBlobDTO | null;
  kontrolaNesuladBlobAsByte?: string[][] | null;
  stavEeldpPopis?: string | null;
  stavEeldpErr?: string | null;
  datumZanikuPPTrva?: boolean | null;
  ukoncPopisZel?: string | null;
  uploadDataSet?: EvidListDochodPoisteniaUploadDataDTO[] | null;
  datumSpracovania?: string | null;
  hromadnaVazbaId?: number | null;
  refCisloDokumentuEzuRiadneho?: string | null;
  zelStat?: string | null;
  stavAkceptovaniaView?: string | null;
  stavSpracovaniaView?: string | null;
  typIdentifikatoraView?: string | null;
  formattedDatumPrijatia?: string | null;
  formattedDatumSpracovania?: string | null;
  formattedDatumVzniku?: string | null;
  formattedDatumZaniku?: string | null;
  formattedDatumOdoslania?: string | null;
  kodPobocky?: string | null;
  opravny?: boolean | null;
};

export type EvidListDochodPoisteniaDBErrorsBlobDTO = {
  binaryStream?: Record<string, unknown> | null;
};

export type EvidListDochodPoisteniaUploadDataDTO = {
  id?: number | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  uuid?: string | null;
  nazov?: string | null;
  typ?: string | null;
  data?: EvidListDochodPoisteniaDBErrorsBlobDTO | null;
  eldp?: EvidListDochodPoisteniaDBDTO | null;
  xmlContent?: string[][] | null;
};

export type RiadokEvidListDochodPoisteniaDBDTO = {
  id?: number | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  uuid?: string | null;
  rok?: number | null;
  znakPoistenia?: string | null;
  mesiacOd?: number | null;
  denOd?: number | null;
  mesiacDo?: number | null;
  denDo?: number | null;
  vz?: number | null;
  vzVylucDob?: number | null;
  dniVylucDob?: number | null;
  eldp?: EvidListDochodPoisteniaDBDTO | null;
  poradCisloRiadok?: number | null;
  rokOd?: number | null;
  rokDo?: number | null;
};

export type VstupDocSPDTO = {
  nazovAPV?: string | null;
  vstup?: number | null;
  verziaAPV?: string | null;
  zhotovitelAPV?: string | null;
  typVstupu?: string | null;
};

export type B2bGenericResponseListKnrErrItemDTO = {
  responseData?: KnrErrItemDTO[] | null;
  info: InfoDTO;
};

export type KnrErrItemDTO = {
  v?: number | null;
  r?: number | null;
  rc?: string | null;
  typZec?: string | null;
  obdobie?: string | null;
  poskoncenipart1?: string | null;
  poskoncenipart2?: string | null;
};

export type B2bGenericResponseChybyResponseDTO = {
  responseData?: ChybyResponseDTO | null;
  info: InfoDTO;
};

export type ChybyResponseDTO = {
  chyby?: string[] | null;
  varovania?: string[] | null;
};

export type PrehladSzcoDTO = {
  cislo_dokumentu_ezu?: string | null;
  cas_prijatia_ezu?: string | null;
  stav?: number | null;
  vstup?: number | null;
  owner?: string | null;
  pocet_reg?: number | null;
};

export type SzcoRegDokumentDTO = {
  id?: number | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  cisloDokumentuEzu?: string | null;
  owner?: string | null;
  stav?: number | null;
  vstup?: number | null;
  casPrijatiaEzu?: string | null;
  casStornovania?: string | null;
  pocetRiadkov?: number | null;
  gridCardSerialnumber?: number | null;
  gridPosition?: string | null;
  errorsBlobAsByte?: string[][] | null;
  warningsBlobAsByte?: string[][] | null;
  errorsBlob?: SzcoRegDokumentErrorsBlobDTO | null;
  warningsBlob?: SzcoRegDokumentErrorsBlobDTO | null;
  szcoRegRiadokList?: SzcoRegRiadokDTO[] | null;
  ssn?: string | null;
  uuid?: string | null;
  eokKlienta?: string | null;
  eokSp?: string | null;
  kodRegisterOrg?: string | null;
  typInterne?: number | null;
  typDokumentu?: string | null;
  stavView?: string | null;
  typVstupu?: string | null;
  itemsForEok?: SzcoRegDokumentItemsForEokDTO | null;
  formattedCasPrijatiaEzu?: string | null;
};

export type SzcoRegDokumentErrorsBlobDTO = {
  binaryStream?: Record<string, unknown> | null;
};

export type SzcoRegDokumentItemsForEokDTO = {
  length?: number | null;
  empty?: boolean | null;
};

export type SzcoRegRiadokDTO = {
  opravaPozastavenia?: boolean | null;
  id?: number | null;
  rodneCislo?: string | null;
  meno?: string | null;
  priezvisko?: string | null;
  cisloOpr?: string | null;
  datumNarodenia?: string | null;
  dic?: string | null;
  ico?: string | null;
  druhOpravnenia?: number | null;
  typRegistracie?: number | null;
  datumVznikuOpravnenia?: string | null;
  datumZanikuOpravnenia?: string | null;
  datumZaciatkuPozastavenia?: string | null;
  datumUkonceniaPozastavenia?: string | null;
  datumVznikuZmeny?: string | null;
  datumStorna?: string | null;
  datumVydaniaOpr?: string | null;
  datumEvidencie?: string | null;
  titulPred?: string | null;
  titulZa?: string | null;
  rodnePriezvisko?: string | null;
  predchadzajucePriezvisko?: string | null;
  cisloPovNaPobyt?: string | null;
  statnaPrislusnost?: string | null;
  pobytUlica?: string | null;
  pobytOrientacneCislo?: string | null;
  pobytSupisneCislo?: string | null;
  pobytObec?: string | null;
  pobytPsc?: string | null;
  pobytStat?: string | null;
  podnikanieUlica?: string | null;
  podnikanieCislo?: string | null;
  podnikanieObec?: string | null;
  podnikaniePsc?: string | null;
  email?: string | null;
  telefon?: string | null;
  cisloDokumentuEzu?: string | null;
  cisloDokumentuEzuReg?: string | null;
  casPrijatia?: string | null;
  user?: string | null;
  vlastnik?: string | null;
  vstup?: number | null;
  typInterne?: number | null;
  ssn?: string | null;
  stavEzu?: number | null;
  poradoveCislo?: number | null;
  szcoRegDokument?: SzcoRegDokumentDTO | null;
  kodRegisterOrg?: string | null;
  lastUpdated?: string | null;
  lastUpdatedBy?: string | null;
  createdDate?: string | null;
  createdBy?: string | null;
  uuid?: string | null;
  datumZaciatkuPozastaveniaPred?: string | null;
  datumUkonceniaPozastaveniaPred?: string | null;
  rserrlog?: string | null;
  stavReg?: number | null;
  stavEzuRSRLIST?: number | null;
  stavRegText?: string | null;
};
