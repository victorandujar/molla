// Customers as the baker knows them: one person per phone, with every order
// they made, what they spent and whether they need watching.
import { hasMailbox, phoneKey, type Order } from '../domain';
import { townName } from './route';

export type Customer = {
  key: string;
  name: string;
  phone: string;
  email: string;
  orders: Order[];
  // Orders that went ahead (not cancelled, not left unpaid).
  count: number;
  spent: number;
  lastDate: string;
  towns: string[];
  prepay: boolean;
  standing: boolean;
};

const counts = (o: Order) =>
  o.status === 'CONFIRMED' || o.status === 'COLLECTED';

export function customersFrom(
  orders: Order[],
  opts: { prepay: Set<string>; standingPhones: Set<string> },
): Customer[] {
  const byPhone = new Map<string, Order[]>();
  for (const o of orders) {
    const key = phoneKey(o.phone);
    byPhone.set(key, [...(byPhone.get(key) || []), o]);
  }
  return [...byPhone.entries()]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) =>
        b.pickupDate.localeCompare(a.pickupDate),
      );
      const latest = sorted[0]!;
      const done = sorted.filter(counts);
      return {
        key,
        name: latest.name,
        phone: latest.phone,
        email: sorted.find((o) => hasMailbox(o.email))?.email ?? '',
        orders: sorted,
        count: done.length,
        spent: done.reduce((n, o) => n + o.total, 0),
        lastDate: latest.pickupDate,
        towns: [
          ...new Set(
            sorted.map((o) => (o.delivery ? townName(o) : 'Recogida')),
          ),
        ],
        prepay: opts.prepay.has(key),
        standing: opts.standingPhones.has(key),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

// "marta", "612 34" or "123 456 789": by name, email or any part of the phone.
export function searchCustomers(list: Customer[], query: string) {
  const q = plain(query.trim());
  if (!q) return list;
  const digits = q.replace(/\D/g, '');
  return list.filter(
    (c) =>
      plain(c.name).includes(q) ||
      plain(c.email).includes(q) ||
      (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)),
  );
}
