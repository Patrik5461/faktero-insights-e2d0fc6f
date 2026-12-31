-- Spoločná adresa firmy na doklady (Patrik 31. 12. 2026, po Eterne 30. 12.).
--
-- Do konca 2026 mal každý používateľ firmy vlastnú adresu. Teraz firma ukazuje
-- všetkým jednu — a tá sa ukladá natrvalo, aby nepreskočila na inú, keď
-- niektorá z ďalších adries prijme prvý mail.
--
-- Poradie nasadenia: najprv kód (funguje aj bez tejto migrácie — spoločnú
-- vypočíta), potom táto migrácia.

-- 1) Príznak spoločnej adresy, najviac jedna na firmu.
alter table public.inbox_addresses
  add column if not exists je_spolocna boolean not null default false;

create unique index if not exists inbox_addresses_jedna_spolocna
  on public.inbox_addresses (company_id)
  where je_spolocna;

-- Jednorazovo: každej firme označiť adresu podľa toho istého pravidla ako
-- `vyberSpolocnuAdresu` (src/lib/faktero/spolocna-adresa.ts) — najstaršia,
-- ktorá už prijala mail, inak najstaršia; pri zhode rozhodne id.
-- Firmy, ktoré príznak už majú (kód ho mohol uložiť), sa preskočia.
update public.inbox_addresses a
set je_spolocna = true
from (
  select distinct on (company_id) id
  from public.inbox_addresses
  where company_id not in (select company_id from public.inbox_addresses where je_spolocna)
  order by company_id, (last_received_at is null), created_at, id
) v
where a.id = v.id;

-- 2) Adresa patrí firme: zrušenie účtu toho, kto ju založil, ju nesmie zmazať
--    (dodávatelia na ňu posielajú). user_id ostáva len informácia, kto ju založil.
alter table public.inbox_addresses
  alter column user_id drop not null;

alter table public.inbox_addresses
  drop constraint if exists inbox_addresses_user_id_fkey;

alter table public.inbox_addresses
  add constraint inbox_addresses_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

comment on column public.inbox_addresses.je_spolocna is
  'Spoločná adresa firmy na doklady (vidia ju všetci členovia). Najviac jedna na firmu. Ostatné adresy firmy ďalej prijímajú.';
comment on column public.inbox_addresses.user_id is
  'Kto adresu založil. Pri zrušení účtu sa vynuluje, adresa ostáva firme.';
