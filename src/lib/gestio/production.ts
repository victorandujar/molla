// What to bake: pieces of each product across the bake's live orders, and
// the quotas they fill.
import { giftCroissants, orderItems, type Order } from '../domain';
import {
  BANANA_HALVES_PER_BAKE,
  PASTRY_UNITS_PER_BAKE,
  extraBreadIds,
  productById,
} from '../config';
import { liveOrders } from './money';

export const pieces = (orders: Order[], product: string) =>
  orders.reduce(
    (n, o) =>
      n +
      orderItems(o)
        .filter((i) => i.product === product)
        .reduce((m, i) => m + i.quantity, 0),
    0,
  );

export type Count = { label: string; value: string; zero: boolean };

export function bakeCounts(
  orders: Order[],
  b: {
    reserved: number;
    capacity: number;
    bananaReserved: number;
    pastryReserved: number;
  },
): { breads: Count[]; others: Count[] } {
  const live = liveOrders(orders);
  const row = (label: string, n: number): Count => ({
    label,
    value: String(n),
    zero: n === 0,
  });
  return {
    breads: [
      row('La de cada semana', pieces(live, 'clasica')),
      row('Masa madre', pieces(live, 'masa-madre')),
      row('Integral 60 %', pieces(live, 'integral')),
      ...extraBreadIds.map((id) =>
        row(productById(id)!.name, pieces(live, id)),
      ),
    ],
    others: [
      {
        label: 'Banana bread',
        value: `${b.bananaReserved / 2} / ${BANANA_HALVES_PER_BAKE / 2}`,
        zero: b.bananaReserved === 0,
      },
      row('Croissants', pieces(live, 'croissant')),
      row(
        'Croissants de regalo',
        live.reduce((n, o) => n + giftCroissants(o), 0),
      ),
      row('Pains au chocolat', pieces(live, 'pain-au-chocolat')),
      {
        label: 'Bollería',
        value: `${b.pastryReserved} / ${PASTRY_UNITS_PER_BAKE}`,
        zero: b.pastryReserved === 0,
      },
    ],
  };
}
