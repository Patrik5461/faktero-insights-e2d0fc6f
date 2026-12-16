-- Účtovník sa nepočíta do limitu používateľov tarify (Patrik 16. 12. 2026).
-- Stav predplatného (skončená skúšobná doba, pozastavenie) platí ďalej aj pre neho.
create or replace function public.faktero_enforce_write()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  kind text := TG_ARGV[0];
  cid uuid := NEW.company_id;
begin
  -- Vnorené IF a to_jsonb: NEW.role má len company_users. Pri jednom IF
  -- s AND PL/pgSQL rozoberie NEW.role aj pre faktúry a padne „record new
  -- has no field role“ (16. 12. 2026 to hodinu blokovalo vystavenie faktúr).
  if kind = 'user' and TG_TABLE_NAME = 'company_users' then
    if (to_jsonb(NEW) ->> 'role') = 'accountant' then
      kind := 'user_uctovnik'; -- bez limitu, len stav predplatného
    end if;
  end if;
  if not public.faktero_can_write(cid, kind) then
    raise exception 'FAKTERO_PLAN_BLOCK:%', kind using errcode = 'P0001';
  end if;
  return NEW;
end
$function$;

create or replace function public.faktero_can_write(_company_id uuid, _kind text)
returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare
  s record;
  p record;
  used integer;
begin
  if _company_id is null then
    return true;
  end if;
  select * into s from public.subscriptions where company_id = _company_id;
  if not found then return false; end if;
  if coalesce(s.billing_suspended, false) then return false; end if;
  if s.status not in ('trialing','active','past_due') then return false; end if;
  if s.status = 'trialing' and s.trial_ends_at is not null and s.trial_ends_at < now() then
    return false;
  end if;
  select * into p from public.subscription_plans where id = s.plan_id;
  if _kind = 'invoice' and p.invoice_limit is not null then
    select count(*) into used from public.invoices
      where company_id = _company_id and created_at >= date_trunc('month', now()) and deleted_at is null;
    if used >= p.invoice_limit then return false; end if;
  end if;
  if _kind = 'api_key' and coalesce(p.api_enabled, false) = false then return false; end if;
  if _kind = 'webhook' and coalesce(p.webhooks_enabled, false) = false then return false; end if;
  if _kind = 'recurring' and coalesce(p.recurring_enabled, false) = false then return false; end if;
  if _kind = 'user' and p.user_limit is not null then
    select count(*) into used from public.company_users
      where company_id = _company_id and role::text <> 'accountant';
    if used >= p.user_limit then return false; end if;
  end if;
  return true;
end
$function$;
