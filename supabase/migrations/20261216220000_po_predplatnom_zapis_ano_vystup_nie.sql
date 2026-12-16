-- Po skončení predplatného (Tony + Patrik 16. 12. 2026): zapisovať aj sťahovať
-- (PDF, ISDOC, XML, exporty do účtovníctva, konektor Pohody) sa dá vo všetkých
-- agendách; zablokované je len ODOSIELANIE dokladov (e-mail, eFaktúra,
-- upomienky, žiadosť o schválenie, odovzdanie mailom, verejný odkaz). Druh
-- 'vystup' teda znamená odoslanie (server: assertOdoslaniePovolene). Stav
-- predplatného sa kontroluje len pri ňom; limity tarify (počet faktúr,
-- používateľov, API, webhooky, opakované faktúry) platia ďalej.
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
  if _kind = 'vystup' then
    if not found then return false; end if;
    if coalesce(s.billing_suspended, false) then return false; end if;
    if s.status not in ('trialing','active','past_due') then return false; end if;
    if s.status = 'trialing' and s.trial_ends_at is not null and s.trial_ends_at < now() then
      return false;
    end if;
    return true;
  end if;
  if not found then return true; end if;
  select * into p from public.subscription_plans where id = s.plan_id;
  if not found then return true; end if;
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
