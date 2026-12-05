// Actions of the delivery round: a stop up or down, back to the order by
// town, and a bag ready.
import { ordersForBake } from '../../store';
import { clearRoute, setPacked, setRoute } from '../store';
import { moveStop, planRoute } from '../route';
import { field, type Action } from './types';

export const routeMove: Action = async (form) => {
  const bake = field(form, 'bake');
  const id = field(form, 'id');
  const dir = field(form, 'dir') === 'up' ? 'up' : 'down';
  const round = planRoute(await ordersForBake(bake)).rounds.find((r) =>
    r.stops.some((s) => s.id === id),
  );
  const ids = round?.stops.map((s) => s.id) ?? [];
  const next = moveStop(ids, id, dir);
  const ok = next !== ids;
  if (ok) await setRoute(bake, next);
  return {
    ok,
    query: { bake, done: ok ? 'ROUTE' : 'none' },
    hash: `parada-${id}`,
  };
};

export const routeReset: Action = async (form) => {
  const bake = field(form, 'bake');
  await clearRoute(bake);
  return { ok: true, query: { bake, done: 'ROUTE_RESET' }, hash: 'ruta' };
};

export const pack: Action = async (form) => {
  const id = field(form, 'id');
  const packed = field(form, 'packed') === 'yes';
  const ok = await setPacked(id, packed);
  return {
    ok,
    query: {
      bake: field(form, 'bake'),
      done: ok ? (packed ? 'PACKED' : 'UNPACKED') : 'none',
    },
    hash: `parada-${id}`,
  };
};
