-- FAK-691 (AI účtovník, fáza 1): znalostná báza zákonov s časovými zneniami.
--
-- 1) zakony_predpisy  — zoznam predpisov, ich znenia (od–do, URL) a čas
--    posledného stiahnutia. Plní skript scripts/zakony/stiahni.ts --zapis.
-- 2) zakony_paragrafy — jednotky (odsek / písmeno / paragraf bez odsekov /
--    príloha) s platnosťou od–do. Rovnaký text vo viacerých po sebe idúcich
--    zneniach = jeden riadok s predĺženou platnosťou.
-- 3) zakony_hladaj()   — fulltext nad jednotkami platnými k dátumu.
--
-- Čítanie aj zápis LEN cez server (service_role): RLS zapnuté, žiadne politiky,
-- právo odobraté PUBLIC (nie len anon — právo drží PUBLIC), anon aj authenticated.
-- Hľadanie bez diakritiky: stĺpec hladaj_text plní skript (malé písmená bez
-- diakritiky, tak ako colne_kody.hladaj), tsvector je z konfigurácie 'simple'.
-- Embeddings zatiaľ nie (rozhodnutie neskôr) — pozri poznámku na konci.

-- ─── 1) Predpisy ─────────────────────────────────────────────────────────────
create table if not exists public.zakony_predpisy (
  id text primary key,                                   -- 'sk-222-2004'
  krajina text not null check (krajina in ('SK', 'CZ')),
  cislo text not null,                                   -- '222/2004 Z. z.'
  skratka text not null,                                 -- 'ZDPH'
  nazov text not null,
  citacia_nazov text not null,                           -- 'o DPH'
  zdroj text not null check (zdroj in ('slov-lex', 'e-sbirka')),
  -- [{ "od": "2025-01-01", "do": "2025-03-31", "url": "https://…" }, …]
  znenia jsonb not null default '[]'::jsonb,
  stiahnute_od date,
  posledne_stiahnutie timestamptz,
  constraint zakony_predpisy_skratka_uq unique (krajina, skratka)
);

-- ─── 2) Jednotky ─────────────────────────────────────────────────────────────
create table if not exists public.zakony_paragrafy (
  id uuid primary key,                                   -- hash(predpis, kluc, platne_od) zo skriptu
  predpis_id text not null references public.zakony_predpisy(id) on delete cascade,
  krajina text not null check (krajina in ('SK', 'CZ')),
  kluc text not null,                                    -- '49', '49|2', '19|3|l', 'príloha č. 7'
  paragraf text not null,                                -- '49', '19a', 'príloha č. 7'
  odsek text,
  pismeno text,
  uroven text not null check (uroven in ('paragraf', 'odsek', 'pismeno', 'priloha')),
  nadpis text,
  uvod text,                                             -- úvodná veta odseku pri písmene
  text text not null,
  hladaj_text text not null,                             -- nadpis + úvod + text, malé bez diakritiky
  hladaj_tsv tsvector generated always as (to_tsvector('simple'::regconfig, hladaj_text)) stored,
  vo_fulltexte boolean not null default true,            -- písmená sú v texte odseku → false
  text_hash text not null,                               -- sha256(nadpis, uvod, text)
  platne_od date not null,
  platne_do date,                                        -- null = platí (aj budúce znenia)
  kotva text not null,                                   -- 'paragraf-49.odsek-2' / 'par_6-odst_2'
  zdroj_url text not null,                               -- URL prvého znenia s týmto textom + kotva
  znenia date[] not null default '{}',                   -- začiatky znení s rovnakým textom
  vytvorene timestamptz not null default now(),
  constraint zakony_paragrafy_platnost_chk check (platne_do is null or platne_do >= platne_od),
  constraint zakony_paragrafy_uq unique (predpis_id, kluc, platne_od)
);

-- Presné vyhľadanie „§ 49 ods. 2 ZDPH k dátumu“.
create index if not exists zakony_paragrafy_ustanovenie_idx
  on public.zakony_paragrafy (krajina, predpis_id, paragraf, platne_od);
-- Fulltext (len jednotky, ktoré sa samostatne hľadajú).
create index if not exists zakony_paragrafy_tsv_idx
  on public.zakony_paragrafy using gin (hladaj_tsv) where vo_fulltexte;

-- ─── Prístup: len server ─────────────────────────────────────────────────────
alter table public.zakony_predpisy enable row level security;
alter table public.zakony_paragrafy enable row level security;
revoke all on public.zakony_predpisy from public, anon, authenticated;
revoke all on public.zakony_paragrafy from public, anon, authenticated;
grant all on public.zakony_predpisy to service_role;
grant all on public.zakony_paragrafy to service_role;

-- ─── 3) Fulltext k dátumu ────────────────────────────────────────────────────
-- p_dotaz je hotový tsquery (zo servera, tsQueryZOtazky: 'odpocit:* | dan:*').
create or replace function public.zakony_hladaj(
  p_dotaz text,
  p_krajina text,
  p_datum date,
  p_predpis text default null,
  p_limit integer default 8
)
returns table (
  id uuid,
  predpis_id text,
  paragraf text,
  odsek text,
  pismeno text,
  uroven text,
  nadpis text,
  uvod text,
  text text,
  platne_od date,
  platne_do date,
  kotva text,
  zdroj_url text,
  skore real
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select z.id, z.predpis_id, z.paragraf, z.odsek, z.pismeno, z.uroven, z.nadpis, z.uvod, z.text,
         z.platne_od, z.platne_do, z.kotva, z.zdroj_url,
         ts_rank_cd(z.hladaj_tsv, q, 1) as skore
  from public.zakony_paragrafy z,
       to_tsquery('simple'::regconfig, p_dotaz) q
  where z.vo_fulltexte
    and z.krajina = p_krajina
    and (p_predpis is null or z.predpis_id = p_predpis)
    and z.platne_od <= p_datum
    and (z.platne_do is null or z.platne_do >= p_datum)
    and z.hladaj_tsv @@ q
  order by skore desc, z.predpis_id, z.kluc
  limit least(greatest(coalesce(p_limit, 8), 1), 50);
$$;
revoke all on function public.zakony_hladaj(text, text, date, text, integer) from public, anon, authenticated;
grant execute on function public.zakony_hladaj(text, text, date, text, integer) to service_role;

-- Embeddings (neskôr, ak sa rozhodne): rozšírenie `vector` 0.8.0 je v projekte
-- dostupné, ale nie je zapnuté. Potom:
--   create extension if not exists vector with schema extensions;
--   alter table public.zakony_paragrafy add column embedding extensions.vector(1024);
--   create index on public.zakony_paragrafy using hnsw (embedding extensions.vector_cosine_ops) where vo_fulltexte;
-- Rozmer podľa zvoleného modelu; embedding sa počíta len pre nový text_hash.
