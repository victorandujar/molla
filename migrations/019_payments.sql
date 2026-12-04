-- Paying by card (Mollie) when ordering, besides cash or Bizum on delivery.
-- A card order waits as PENDING_PAYMENT, holding its loaves, until Mollie
-- reports it paid (then CONFIRMED) or the hold runs out (then CANCELLED).
-- `payment_id` is Mollie's id (tr_…); the payment's own state lives in the
-- snapshot (`payment`). Backwards compatible: the previous deployment never
-- writes the new status or columns, and an order it inserts is paid on
-- delivery as before.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('PENDING_PAYMENT','CONFIRMED','COLLECTED','CANCELLED'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS orders_payment_id_idx
  ON orders(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pending_payment_idx
  ON orders(payment_expires_at) WHERE status = 'PENDING_PAYMENT';
-- Phones (normalised, see phoneKey) that did not collect an order and did
-- not warn: from then on they can only order paying by card. The owner adds
-- and removes them from the panel.
CREATE TABLE IF NOT EXISTS prepay_required (
 phone text PRIMARY KEY,
 order_code text,
 created_at timestamptz NOT NULL DEFAULT now()
);
