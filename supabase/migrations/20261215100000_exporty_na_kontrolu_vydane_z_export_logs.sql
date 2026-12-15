-- Vydaná faktúra nemá export_job_id — používateľ exportu sa nájde cez export_logs
-- (export bez prihláseného používateľa, napr. serverový účet). Timotea 15. 12. 2026.
create or replace function public.zapis_export_na_kontrolu()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_user uuid := auth.uid();
  v_job uuid := null;
  v_druh text;
begin
  if new.exported_at is null or new.exported_at is not distinct from old.exported_at then
    return new;
  end if;
  v_druh := case tg_table_name
    when 'invoices' then 'vystavena'
    when 'purchase_invoices' then 'prijata'
    else 'doklad'
  end;
  if tg_table_name <> 'invoices' then
    v_job := (to_jsonb(new) ->> 'export_job_id')::uuid;
  else
    select l.export_job_id into v_job from public.export_logs l
     where l.invoice_id = new.id order by l.created_at desc limit 1;
  end if;
  if v_user is null and v_job is not null then
    select created_by into v_user from public.export_jobs where id = v_job;
  end if;
  if v_user is null then
    return new;
  end if;
  insert into public.exporty_na_kontrolu (user_id, company_id, druh, doklad_id, exportovane_at, export_job_id, skontrolovane_at)
  values (v_user, new.company_id, v_druh, new.id, new.exported_at, v_job, null)
  on conflict (user_id, druh, doklad_id) do update
    set exportovane_at = excluded.exportovane_at,
        export_job_id = coalesce(excluded.export_job_id, public.exporty_na_kontrolu.export_job_id),
        skontrolovane_at = null;
  return new;
exception when others then
  return new;
end;
$$;
