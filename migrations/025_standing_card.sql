-- "Pa fix" paid by card: signing up authorises the card at Mollie (0 €) and
-- each delivery is charged on its own when its bake closes. PENDING is a
-- sign-up whose card is not authorised yet: it places no orders and is
-- deleted after two days. Backwards compatible: the previous deployment
-- neither writes these columns nor creates PENDING rows.
ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('PENDING','ACTIVE','PAUSED','CANCELLED'));
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS payment text NOT NULL DEFAULT 'cash' CHECK (payment IN ('cash','card')),
  ADD COLUMN IF NOT EXISTS mollie_customer_id text,
  ADD COLUMN IF NOT EXISTS mollie_mandate_id text,
  ADD COLUMN IF NOT EXISTS card_label text,
  ADD COLUMN IF NOT EXISTS setup_payment_id text;
-- Any bread of the menu, not only the weekly loaf: the other products of
-- each delivery, by order field ({"kalamata":1,"croissant":2}). `quantity`
-- and `banana` stay as they are. An order needs at least one of them.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS extras jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
    WHERE conrelid='subscriptions'::regclass AND contype='c'
      AND pg_get_constraintdef(oid) LIKE '%quantity + banana%'
  LOOP
    EXECUTE format('ALTER TABLE subscriptions DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_not_empty_check
  CHECK (quantity + banana > 0 OR extras <> '{}'::jsonb);
