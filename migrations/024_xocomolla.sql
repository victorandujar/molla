-- The pain au chocolat is now sold as «Xocomolla». Only the visible name
-- changes: the id, the price and every order line stay as they are.
-- Backwards compatible: the previous deployment only reads this name.
UPDATE products SET name = 'Xocomolla' WHERE id = 'pain-au-chocolat';
