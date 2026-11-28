-- The five breads with a filling, also on the wholegrain dough (the one of
-- «Integral 60 %»), at the same price. Prices match src/lib/config.ts
-- (`extraBreads`); the reservation transaction rejects any mismatch. They
-- share the bake's capacity with the other breads.
-- Backwards compatible: the previous deployment never orders them.
INSERT INTO products (id, name, price) VALUES
  ('kalamata-integral', 'Aceitunas negras y romero · integral', 650),
  ('nueces-integral', 'Nueces · integral', 700),
  ('nueces-naranja-integral', 'Nueces y naranja · integral', 700),
  ('chocolate-integral', 'Chocolate · integral', 800),
  ('pasas-pistachos-integral', 'Pasas, arándanos y pistachos · integral', 900)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, price = EXCLUDED.price;
