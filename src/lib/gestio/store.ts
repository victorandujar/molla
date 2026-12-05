// What only the owner's panel writes and reads: the order of the delivery
// round, which bags are ready, and every order for the customer list. Kept
// in the order's snapshot, so no table changes; editing an order keeps them.
import { demo, sql, useDemo } from '../store';
import type { Order } from '../domain';

// The round in this order: stop 1, 2, 3… for the ids given, in this bake.
export async function setRoute(bakeId: string, ids: string[]) {
  if (useDemo())
    return demo((d) => {
      ids.forEach((id, i) => {
        const o = d.orders.find((o) => o.id === id && o.bakeId === bakeId);
        if (o) o.routeStop = i + 1;
      });
    });
  await sql!.begin(async (tx) => {
    for (const [i, id] of ids.entries())
      await tx`UPDATE orders SET snapshot=jsonb_set(snapshot,'{routeStop}',${tx.json(i + 1)}) WHERE id=${id} AND bake_id=${bakeId}`;
  });
}

// Back to the default order (by town) for the whole bake.
export async function clearRoute(bakeId: string) {
  if (useDemo())
    return demo((d) => {
      for (const o of d.orders) if (o.bakeId === bakeId) delete o.routeStop;
    });
  await sql!`UPDATE orders SET snapshot=snapshot - 'routeStop' WHERE bake_id=${bakeId}`;
}

// The bag of an order is ready (or not any more). Returns whether it exists.
export async function setPacked(id: string, packed: boolean) {
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === id);
      if (o) o.packed = packed;
      return !!o;
    });
  const rows =
    await sql!`UPDATE orders SET snapshot=jsonb_set(snapshot,'{packed}',${sql!.json(packed)}) WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

// Every order ever made, newest first: the customer list is built from it.
// A small bakery's history fits; the cap keeps a page load bounded.
export async function allOrders(): Promise<Order[]> {
  if (useDemo())
    return demo((d) =>
      [...d.orders].sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || ''),
      ),
    );
  const rows =
    await sql!`SELECT snapshot, status FROM orders ORDER BY created_at DESC LIMIT 5000`;
  return rows.map((r) => ({ ...(r.snapshot as Order), status: r.status }));
}
