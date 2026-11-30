-- The oven's limit goes from 16 to 25 loaves per bake. Every bake not yet
-- baked (open, sold out, closed, and the Christmas ones) gets 25, so manual
-- orders after the close fit too. New bakes copy the capacity of the latest
-- weekly bake, so 25 carries forward from here on.
UPDATE bakes SET capacity = 25 WHERE status != 'COMPLETED' AND capacity < 25;
