-- Business orders (noted from the owner's panel) can take up to 40 of a
-- product in one line; the customer caps stay in the form (domain.ts).
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_quantity_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_quantity_check
  CHECK (quantity BETWEEN 1 AND 40);
