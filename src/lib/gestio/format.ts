// Small formatting helpers shared by every screen of the owner's panel.
import type { Order } from '../domain';
import { onCard, paidOnline } from '../domain';
import { pickupDay } from '../email-templates';
import { money } from '../config';

export const statusLabels: Record<Order['status'], string> = {
  PENDING_PAYMENT: 'Esperando pago',
  CONFIRMED: 'Pendiente',
  COLLECTED: 'Entregado',
  CANCELLED: 'Cancelado',
};

// How each order is paid, at a glance.
export const payBadge = (o: Pick<Order, 'payment'>) => {
  const p = o.payment;
  if (p?.failed) return '⚠️ Tarjeta rechazada · cobrar al entregar';
  if (!p || p.method === 'cash') return 'Efectivo al entregar';
  if (p.method === 'bizum') return 'Bizum al entregar';
  return {
    DUE: 'Tarjeta · se cobra sola al cierre',
    PENDING: 'Tarjeta · esperando pago',
    PAID: '💳 PAGADO con tarjeta',
    FAILED: 'Tarjeta · no pagado',
    REFUNDED: 'Tarjeta · reembolsado',
    REFUND_FAILED: '⚠️ Tarjeta · REEMBOLSO PENDIENTE (hazlo en Mollie)',
  }[p.status];
};

// What to do with the money at the door: nothing, or collect it.
export const doorPayment = (o: Pick<Order, 'payment' | 'total'>) =>
  paidOnline(o)
    ? { paid: true as const, text: 'Ya pagado con tarjeta · no cobrar' }
    : onCard(o)
      ? { paid: true as const, text: 'Se cobra sola en su tarjeta · no cobrar' }
      : {
          paid: false as const,
          text: `Cobrar ${money(o.total)} · ${o.payment?.method === 'bizum' ? 'Bizum' : 'efectivo'}`,
        };

export const bakeLabel = (b: { number: string; pickupDate: string }) =>
  `${b.number} · ${pickupDay(b.pickupDate)}`;

const madrid = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', ...options });

export const shortDate = (at: string) =>
  madrid({
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at));
export const dayMonth = (at: string) =>
  madrid({ day: 'numeric', month: 'short' }).format(new Date(at));
export const closeTime = (deadline: string) =>
  madrid({ weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(
    new Date(deadline),
  );

// Links that open the phone's own apps.
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const whatsappHref = (phone: string, text?: string) => {
  const digits = phone.replace(/\D/g, '');
  const base = `https://wa.me/${digits.length === 9 ? `34${digits}` : digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
};
export const mapsHref = (address: string, town: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, ${town}`)}`;

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
// "1 pedido", "2 pedidos".
export const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
