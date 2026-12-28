// The money of one bake: what goes by card (paid, or a pa fix
// charged at the close), what is still to
// collect at the door (cash or Bizum) and, once delivered, what came in by
// each way. Cancelled orders and card payments still open never count.
import { onCard, type Order } from '../domain';

type Money = Pick<
  Order,
  'status' | 'payment' | 'total' | 'shipping' | 'business' | 'discount'
>;

export const liveOrders = <T extends Pick<Order, 'status'>>(orders: T[]) =>
  orders.filter((o) => o.status === 'CONFIRMED' || o.status === 'COLLECTED');

const sum = <T>(list: T[], f: (x: T) => number) =>
  list.reduce((n, x) => n + f(x), 0);
const byDoor = (o: Money) => (o.payment?.method === 'bizum' ? 'bizum' : 'cash');

export type BakeMoney = {
  // Every live order, paid or not.
  total: number;
  card: number;
  // Still to collect at the door, and how.
  due: number;
  dueCash: number;
  dueBizum: number;
  // Collected at the door (orders marked delivered).
  cash: number;
  bizum: number;
  shipping: number;
  // Discounts the owner gave, already taken off the totals.
  discount: number;
  // What businesses (cafés, restaurants) ordered, at business prices.
  business: number;
};

export function bakeMoney(orders: Money[]): BakeMoney {
  const live = liveOrders(orders);
  const atDoor = live.filter((o) => !onCard(o));
  const due = atDoor.filter((o) => o.status === 'CONFIRMED');
  const got = atDoor.filter((o) => o.status === 'COLLECTED');
  return {
    total: sum(live, (o) => o.total),
    card: sum(live.filter(onCard), (o) => o.total),
    due: sum(due, (o) => o.total),
    dueCash: sum(
      due.filter((o) => byDoor(o) === 'cash'),
      (o) => o.total,
    ),
    dueBizum: sum(
      due.filter((o) => byDoor(o) === 'bizum'),
      (o) => o.total,
    ),
    cash: sum(
      got.filter((o) => byDoor(o) === 'cash'),
      (o) => o.total,
    ),
    bizum: sum(
      got.filter((o) => byDoor(o) === 'bizum'),
      (o) => o.total,
    ),
    shipping: sum(live, (o) => o.shipping || 0),
    discount: sum(live, (o) => o.discount || 0),
    business: sum(
      live.filter((o) => o.business),
      (o) => o.total,
    ),
  };
}

// The close of a bake: what came in, what did not, and how it compares with
// the one before.
export type CashUp = BakeMoney & {
  orders: number;
  delivered: number;
  notDelivered: number;
  // Change in total against the previous bake, in cents (null: none before).
  vsPrevious: number | null;
};

export function cashUp(orders: Money[], previous?: Money[]): CashUp {
  const live = liveOrders(orders);
  const money = bakeMoney(orders);
  return {
    ...money,
    orders: live.length,
    delivered: live.filter((o) => o.status === 'COLLECTED').length,
    notDelivered: live.filter((o) => o.status === 'CONFIRMED').length,
    vsPrevious: previous ? money.total - bakeMoney(previous).total : null,
  };
}
