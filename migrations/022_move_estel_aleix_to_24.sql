-- One-off fix (18 Dec 2026): the panel noted Estel's and Aleix's orders for
-- Thursday 24 in Wednesday 23's bake, several times each. For each of them,
-- the latest live order moves to the 24th's bake (as «Cambiar de hornada»
-- does) and the repeats are cancelled without email (as «Borrar sin avisar»).
-- It only acts if the repeats are true copies (same lines, same delivery);
-- otherwise it stops the deploy and lists what it found, changing nothing.
-- Without both bakes or without those orders (another database) it does nothing.
DO $$
DECLARE
  b23 text;
  b24 record;
  who text;
  keep uuid;
  kinds int;
  found text := '';
BEGIN
  SELECT id INTO b23 FROM bakes
    WHERE (pickup_date AT TIME ZONE 'Europe/Madrid')::date = '2026-12-23';
  SELECT id, pickup_date, pickup_window INTO b24 FROM bakes
    WHERE (pickup_date AT TIME ZONE 'Europe/Madrid')::date = '2026-12-24';
  IF b23 IS NULL OR b24.id IS NULL THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE fix_orders ON COMMIT DROP AS
    SELECT o.id, o.created_at, o.snapshot,
      lower(split_part(trim(o.snapshot->>'name'), ' ', 1)) AS person,
      coalesce((SELECT string_agg(i.product_id || 'x' || i.quantity, ',' ORDER BY i.product_id)
        FROM order_items i WHERE i.order_id = o.id), '')
        || '|' || coalesce(o.snapshot->'delivery'->>'town', 'recogida')
        || '|' || coalesce(o.snapshot->'delivery'->>'address', '')
        || '|' || coalesce(o.snapshot->>'phone', '') AS shape
    FROM orders o
    WHERE o.bake_id = b23
      AND o.status = 'CONFIRMED'
      AND lower(split_part(trim(o.snapshot->>'name'), ' ', 1)) IN ('estel', 'aleix');

  -- Already one in the 24th (noted again by hand): leave it all as it is.
  IF EXISTS (SELECT 1 FROM orders o WHERE o.bake_id = b24.id AND o.status = 'CONFIRMED'
      AND lower(split_part(trim(o.snapshot->>'name'), ' ', 1)) IN ('estel', 'aleix'))
      AND EXISTS (SELECT 1 FROM fix_orders) THEN
    RAISE EXCEPTION 'Estel o Aleix ya tienen pedido en el 24: no se toca nada.';
  END IF;

  FOR who IN SELECT DISTINCT f.person FROM fix_orders f LOOP
    SELECT count(DISTINCT shape) INTO kinds FROM fix_orders f WHERE f.person = who;
    IF kinds > 1 THEN
      SELECT string_agg(
        (f.snapshot->>'code') || ' ' || (f.snapshot->>'name') || ' ' ||
        split_part(f.shape, '|', 1) || ' ' || split_part(f.shape, '|', 2) ||
        ' ' || to_char(f.created_at AT TIME ZONE 'Europe/Madrid', 'DD HH24:MI'),
        '; ' ORDER BY f.created_at)
        INTO found FROM fix_orders f WHERE f.person = who;
      RAISE EXCEPTION 'Pedidos de % distintos entre sí, no se toca nada: %', who, found;
    END IF;
  END LOOP;

  FOR who IN SELECT DISTINCT f.person FROM fix_orders f LOOP
    SELECT f.id INTO keep FROM fix_orders f
      WHERE f.person = who ORDER BY f.created_at DESC LIMIT 1;
    -- The repeats: cancelled, no email.
    UPDATE orders SET status = 'CANCELLED',
      snapshot = jsonb_set(snapshot, '{status}', '"CANCELLED"')
      WHERE id IN (SELECT f.id FROM fix_orders f WHERE f.person = who AND f.id <> keep);
    -- The one kept: to the 24th, date and window following the bake.
    UPDATE orders SET bake_id = b24.id,
      snapshot = snapshot
        || jsonb_build_object(
          'bakeId', b24.id,
          'pickupDate', to_char(b24.pickup_date AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'pickupWindow', CASE WHEN snapshot ? 'delivery' THEN '12:00–14:00'
            ELSE coalesce(b24.pickup_window, snapshot->>'pickupWindow') END)
      WHERE id = keep;
  END LOOP;

  -- Nothing of theirs is left live in the 23rd.
  IF EXISTS (SELECT 1 FROM orders o WHERE o.bake_id = b23 AND o.status = 'CONFIRMED'
      AND lower(split_part(trim(o.snapshot->>'name'), ' ', 1)) IN ('estel', 'aleix')) THEN
    RAISE EXCEPTION 'Quedan pedidos de Estel o Aleix en el 23: no se toca nada.';
  END IF;
END $$;
