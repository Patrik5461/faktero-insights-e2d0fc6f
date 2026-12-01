-- Uvítací e-mail s odkazmi na aplikácie (FAK-670). Ide len účtom založeným od
-- spustenia (2026-12-01) po potvrdení e-mailu — migrovaní klienti majú účet starší.
create table if not exists public.uvitacie_maily (
  user_id uuid primary key references auth.users(id) on delete cascade,
  odoslane_at timestamptz,
  pokusy int not null default 0,
  chyba text,
  created_at timestamptz not null default now()
);
alter table public.uvitacie_maily enable row level security;
revoke all on public.uvitacie_maily from public, anon, authenticated;
grant all on public.uvitacie_maily to service_role;

create or replace function public.uvitacie_maily_na_odoslanie(p_limit int default 50)
returns table (user_id uuid, email text, meno text)
language sql
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text,
         nullif(trim(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), '')
  from auth.users u
  left join public.uvitacie_maily m on m.user_id = u.id
  where u.created_at >= timestamptz '2026-12-01 00:00:00+01'
    and u.email_confirmed_at is not null
    and u.email is not null
    and u.deleted_at is null
    and coalesce(u.is_anonymous, false) = false
    and (m.user_id is null or (m.odoslane_at is null and m.pokusy < 3))
  order by u.email_confirmed_at
  limit greatest(1, least(p_limit, 200));
$$;
revoke all on function public.uvitacie_maily_na_odoslanie(int) from public, anon, authenticated;
grant execute on function public.uvitacie_maily_na_odoslanie(int) to service_role;
