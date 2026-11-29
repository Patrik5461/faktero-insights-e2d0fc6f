-- Audit 24. 11. 2026 (bezpečnosť #1): admin firmy vedel cez REST prepísať
-- key_hash / firmy / revoked_at existujúceho kľúča — aj kľúča účtu iného
-- človeka — a prevziať tak prístup k jeho firmám. Strážca
-- api_keys_ucet_len_pre_seba sa spúšťal len pri zmene ucet_user_id.
--
-- Prehliadač (api-kluce.tsx) smie:
--   * založiť firemný kľúč: company_id, mode, name, prefix, key_hash
--   * premenovať a zneplatniť: name, revoked_at
-- Všetko ostatné (kľúč účtu, firmy, last_used_at) robí server cez service_role.

revoke insert, update on public.api_keys from authenticated;
grant insert (company_id, mode, name, prefix, key_hash) on public.api_keys to authenticated;
grant update (name, revoked_at) on public.api_keys to authenticated;

-- Zneplatnený kľúč sa nedá oživiť (ani zmeniť dátum zneplatnenia) mimo servera.
create or replace function public.api_keys_zrusenie_natrvalo()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and old.revoked_at is not null
     and new.revoked_at is distinct from old.revoked_at then
    raise exception 'Zneplatnený API kľúč sa nedá obnoviť ani zmeniť.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists api_keys_zrusenie_natrvalo on public.api_keys;
create trigger api_keys_zrusenie_natrvalo
  before update of revoked_at on public.api_keys
  for each row execute function public.api_keys_zrusenie_natrvalo();
