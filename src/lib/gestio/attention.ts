// What needs the baker's hand in this bake, most urgent first. Empty when
// all is well, so the panel shows nothing.
import {
  hasMailbox,
  onCard,
  paidOnline,
  phoneKey,
  type Order,
} from '../domain';
import { plural } from './format';
import type { Phase } from './phase';

export type Alert = { tone: 'urgent' | 'todo'; text: string; href: string };

type Watched = Pick<
  Order,
  | 'id'
  | 'code'
  | 'name'
  | 'phone'
  | 'email'
  | 'status'
  | 'payment'
  | 'delivery'
  | 'emailStatus'
>;

export function attention(
  orders: Watched[],
  prepayPhones: Set<string>,
  phase: Phase,
): Alert[] {
  const live = orders.filter(
    (o) => o.status === 'CONFIRMED' || o.status === 'COLLECTED',
  );
  const pending = live.filter((o) => o.status === 'CONFIRMED');
  const at = (o: Watched) => `#pedido-${o.id}`;
  const alerts: Alert[] = [];
  for (const o of orders.filter((o) => o.payment?.status === 'REFUND_FAILED'))
    alerts.push({
      tone: 'urgent',
      text: `Reembolso pendiente de ${o.name} (${o.code}): Mollie no lo hizo, devuélvelo a mano en su panel.`,
      href: at(o),
    });
  for (const o of pending.filter((o) => o.payment?.failed))
    alerts.push({
      tone: 'urgent',
      text: `La tarjeta de ${o.name} (${o.code}) no ha pasado: cóbrale al entregar.`,
      href: at(o),
    });
  if (phase === 'done')
    for (const o of live.filter((o) => onCard(o) && !paidOnline(o)))
      alerts.push({
        tone: 'urgent',
        text: `El cobro con tarjeta de ${o.name} (${o.code}) sigue sin confirmarse: míralo en Mollie.`,
        href: at(o),
      });
  for (const o of pending.filter((o) => o.delivery && !o.delivery.address))
    alerts.push({
      tone: 'urgent',
      text: `${o.name} (${o.code}) es a domicilio y no tiene dirección.`,
      href: at(o),
    });
  if (phase === 'done')
    for (const o of pending)
      alerts.push({
        tone: 'urgent',
        text: `${o.name} (${o.code}) no está marcado como entregado.`,
        href: at(o),
      });
  for (const o of pending.filter(
    (o) => prepayPhones.has(phoneKey(o.phone)) && !onCard(o),
  ))
    alerts.push({
      tone: 'todo',
      text: `${o.name} (${o.code}) no recogió la última vez y este pedido no está pagado: cóbralo antes de entregarlo.`,
      href: at(o),
    });
  for (const o of live.filter(
    (o) => o.emailStatus === 'FAILED' && hasMailbox(o.email),
  ))
    alerts.push({
      tone: 'todo',
      text: `A ${o.name} (${o.code}) no le llegó el email de confirmación: avísale por WhatsApp.`,
      href: at(o),
    });
  const waiting = orders.filter((o) => o.status === 'PENDING_PAYMENT').length;
  if (waiting)
    alerts.push({
      tone: 'todo',
      text: `${plural(waiting, 'pedido está pagando', 'pedidos están pagando')} con tarjeta ahora mismo. Si no pagan en 30 minutos, se anulan solos.`,
      href: '#pedidos',
    });
  return alerts;
}
