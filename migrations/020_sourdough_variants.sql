-- Sourdough instead of poolish, 1 € more: the «Integral 60 %» and the olive
-- and walnut breads (white or wholegrain dough). Prices match
-- src/lib/config.ts (`extraBreads`); the reservation transaction rejects any
-- mismatch. They share the bake's capacity with the other breads.
-- Backwards compatible: the previous deployment never orders them.
INSERT INTO products (id, name, price) VALUES
  ('integral-masa-madre', 'Integral 60 % · masa madre', 600),
  ('kalamata-masa-madre', 'Aceitunas negras y romero · masa madre', 750),
  ('kalamata-integral-masa-madre', 'Aceitunas negras y romero · integral · masa madre', 750),
  ('nueces-masa-madre', 'Nueces · masa madre', 800),
  ('nueces-integral-masa-madre', 'Nueces · integral · masa madre', 800)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, price = EXCLUDED.price;
