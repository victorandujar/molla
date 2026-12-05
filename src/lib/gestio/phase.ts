// Where a bake is in its life, as the baker lives it: taking orders, closed
// and kneading, out delivering, done. The panel leads with what each step
// needs.
import type { BakeState } from '../domain';

export const phases = [
  { id: 'open', label: 'Pedidos abiertos' },
  { id: 'baking', label: 'Cerrada: a amasar' },
  { id: 'delivery', label: 'Día de reparto' },
  { id: 'done', label: 'Cierre de caja' },
] as const;
export type Phase = (typeof phases)[number]['id'];

const madridDay = (at: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(
    new Date(at),
  );

export function bakePhase(
  b: { status: BakeState; deadline: string; pickupDate: string },
  now = Date.now(),
): Phase {
  const day = madridDay(now);
  const pickupDay = madridDay(Date.parse(b.pickupDate));
  if (b.status === 'COMPLETED' || day > pickupDay) return 'done';
  if (day === pickupDay) return 'delivery';
  const taking =
    (b.status === 'OPEN' || b.status === 'UPCOMING') &&
    now < Date.parse(b.deadline);
  return taking ? 'open' : 'baking';
}

// The bake to show by default: the one still to bake and deliver, even after
// the shop has moved on to next week's.
export function bakeToShow<
  T extends { id: string; status: BakeState; pickupDate: string },
>(bakes: T[], active: T, wanted: string | null, now = Date.now()): T {
  const toBake = bakes.findLast(
    (b) =>
      b.status !== 'COMPLETED' && Date.parse(b.pickupDate) > now - 12 * 3600000,
  );
  return bakes.find((b) => b.id === wanted) || toBake || active;
}

// The bake on show can be closed early while it takes orders, and reopened
// before its usual close.
export const closable = (
  b: { status: BakeState; deadline: string },
  now = Date.now(),
) =>
  Date.parse(b.deadline) > now &&
  (b.status === 'OPEN' || b.status === 'SOLD_OUT');
