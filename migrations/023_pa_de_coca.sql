-- Pa de coca: the piece (~300 g) and the pack of two. Prices match
-- src/lib/config.ts (COCA_PIECE_PRICE_CENTS, COCA_PACK_PRICE_CENTS) and are
-- still to be confirmed; syncCatalog keeps them in step if config changes.
-- They share the bake's capacity with the other breads.
-- Backwards compatible: the previous deployment never orders them.
INSERT INTO products (id, name, price) VALUES
  ('pa_de_coca', 'Pa de coca', 250),
  ('pa_de_coca_pack', 'Pa de coca · pack de 2', 450)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, price = EXCLUDED.price;
