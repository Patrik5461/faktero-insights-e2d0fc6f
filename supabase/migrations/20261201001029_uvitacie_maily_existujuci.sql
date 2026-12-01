-- Jednorazové oznámenie o aplikáciách doterajším používateľom (FAK-670).
-- Len účty, ktoré sa už aspoň raz prihlásili (migrovaní klienti bez pozvánky
-- sa neprihlásili nikdy), nie testovacie/demo adresy, a nikto dvakrát.
alter table public.uvitacie_maily add column if not exists druh text not null default 'novy';

create or replace function public.uvitacie_maily_existujuci(p_limit int default 50)
returns table (user_id uuid, email text)
language sql
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text
  from auth.users u
  left join public.uvitacie_maily m on m.user_id = u.id
  where u.created_at < timestamptz '2026-12-01 00:00:00+01'
    and u.email_confirmed_at is not null
    and u.last_sign_in_at is not null
    and u.email is not null
    and u.deleted_at is null
    and coalesce(u.is_anonymous, false) = false
    and u.email !~* '(^|[.+_-])(qa|demo|test)([0-9]*)([.+_-]|@)|@example\.'
    and (m.user_id is null or (m.odoslane_at is null and m.pokusy < 3))
  order by u.created_at
  limit greatest(1, least(p_limit, 200));
$$;
revoke all on function public.uvitacie_maily_existujuci(int) from public, anon, authenticated;
grant execute on function public.uvitacie_maily_existujuci(int) to service_role;

-- Cron (po nasadení endpointu): skopíruje príkaz faktero-odstavky so zmenenou cestou,
-- aby sa token nepísal do repa.
-- select cron.schedule('faktero-uvitacie-maily', '*/10 * * * *',
--   replace((select command from cron.job where jobname = 'faktero-odstavky'),
--           '/hooks/odstavky', '/hooks/uvitacie-maily'));
