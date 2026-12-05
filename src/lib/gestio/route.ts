// The delivery round of a bake. The stops start in a sensible order (towns
// along the way, see `routeTownOrder`), the baker moves them up or down for
// this bake, and Google Maps gets them in that order.
import type { Order } from '../domain';
import { deliveryTowns, townById, type TownId } from '../delivery';
import { liveOrders } from './money';

// The default way round, leaving from Santa Coloma de Cervelló: west and
// north first, then Llobregat down to the coast, back up by Sant Boi.
// Change the order here; every town must appear once (tests check it).
export const routeTownOrder: readonly TownId[] = [
  'santa-coloma',
  'la-palma',
  'cervello',
  'vallirana',
  'corbera',
  'palleja',
  'sant-andreu',
  'el-papiol',
  'molins',
  'sant-vicenc',
  'sant-feliu',
  'sant-just',
  'esplugues',
  'sant-joan',
  'cornella',
  'barcelona',
  'el-prat',
  'sant-boi',
  'viladecans',
  'gava',
  'begues',
  'sant-climent',
  'torrelles',
];

type Stop = Pick<
  Order,
  'id' | 'name' | 'status' | 'delivery' | 'pickupWindow' | 'routeStop'
>;

// The town of an order, from its id or (older orders) its name.
const townOf = (o: Stop) => {
  const t = o.delivery?.town || '';
  return townById(t) ?? deliveryTowns.find((d) => d.name === t);
};
const townRank = (o: Stop) => {
  const id = townOf(o)?.id;
  const i = id ? routeTownOrder.indexOf(id) : -1;
  return i < 0 ? routeTownOrder.length : i;
};
export const townName = (o: Stop) => townOf(o)?.name ?? o.delivery?.town ?? '';

// Stops the baker placed by hand come first, in that order; the rest follow
// by town (a new order after the route was set goes to the end).
export const byRoute = (a: Stop, b: Stop) =>
  (a.routeStop ?? Infinity) - (b.routeStop ?? Infinity) ||
  townRank(a) - townRank(b) ||
  a.name.localeCompare(b.name);

export type Round<T extends Stop> = { window: string; stops: T[] };
export type RoutePlan<T extends Stop> = { rounds: Round<T>[]; pickups: T[] };

// Home deliveries by round (midday, and Wednesday evening), in route order;
// pickups apart, by name.
export function planRoute<T extends Stop>(orders: T[]): RoutePlan<T> {
  const live = liveOrders(orders);
  const rounds = new Map<string, T[]>();
  for (const o of live.filter((o) => o.delivery)) {
    const list = rounds.get(o.pickupWindow) || [];
    list.push(o);
    rounds.set(o.pickupWindow, list);
  }
  return {
    rounds: [...rounds.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([window, stops]) => ({ window, stops: stops.sort(byRoute) })),
    pickups: live
      .filter((o) => !o.delivery)
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

// The round's ids after moving one stop up or down (unchanged at the ends).
export function moveStop(ids: string[], id: string, dir: 'up' | 'down') {
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const next = [...ids];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

// Google Maps directions through the stops, in order, from where the baker
// is. A link takes a destination and up to 9 stops on the way, so a longer
// round comes in legs: each one starts where the previous ended.
export const MAPS_STOPS_PER_LEG = 10;
export function mapsLegs(places: string[]) {
  const legs: string[] = [];
  for (let i = 0; i < places.length; i += MAPS_STOPS_PER_LEG) {
    const chunk = places.slice(i, i + MAPS_STOPS_PER_LEG);
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    if (i > 0) url.searchParams.set('origin', places[i - 1]!);
    url.searchParams.set('destination', chunk[chunk.length - 1]!);
    if (chunk.length > 1)
      url.searchParams.set('waypoints', chunk.slice(0, -1).join('|'));
    url.searchParams.set('travelmode', 'driving');
    legs.push(url.href);
  }
  return legs;
}
// The address Google Maps searches for one stop.
export const placeOf = (o: Stop) =>
  [o.delivery?.address, townName(o)].filter(Boolean).join(', ');
