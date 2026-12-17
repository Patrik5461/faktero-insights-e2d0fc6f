-- Úplné zmazanie faktúry so skladovými položkami padalo na
-- FAKTERO_STOCK:invoice_item_locked (Patrik 17. 12. 2026 „oprav aj to mazanie
-- faktúry“). Pri kaskáde (delete z invoices) je hlavička už preč, status vyjde
-- NULL a `NULL NOT IN ('sent','paid')` nie je pravda — spadlo to do výnimky.
-- Zámok položiek odoslanej/uhradenej faktúry ostáva; len chýbajúca hlavička
-- (kaskádové mazanie celej faktúry) už nezablokuje.
CREATE OR REPLACE FUNCTION public.trg_lock_invoice_items_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _status text;
  _inv_id uuid;
  _has_stock boolean;
BEGIN
  -- Service role bypass for admin repair
  IF current_user = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    _inv_id := OLD.invoice_id;
    _has_stock := OLD.stock_item_id IS NOT NULL;
  ELSE
    _inv_id := NEW.invoice_id;
    _has_stock := NEW.stock_item_id IS NOT NULL OR (TG_OP = 'UPDATE' AND OLD.stock_item_id IS NOT NULL);
  END IF;

  IF NOT _has_stock THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT status INTO _status FROM public.invoices WHERE id = _inv_id;
  IF _status IS NULL OR _status NOT IN ('sent','paid') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'FAKTERO_STOCK:invoice_item_locked' USING ERRCODE = 'P0001';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'FAKTERO_STOCK:invoice_item_locked' USING ERRCODE = 'P0001';
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.quantity IS DISTINCT FROM OLD.quantity
       OR NEW.product_id IS DISTINCT FROM OLD.product_id
       OR NEW.stock_item_id IS DISTINCT FROM OLD.stock_item_id THEN
      RAISE EXCEPTION 'FAKTERO_STOCK:invoice_item_locked' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END
$function$;
