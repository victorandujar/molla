// Messages the baker sends by WhatsApp or pastes in a chat, already written in
// the customer's language so there is only "send" left to press.
import { orderItems, type Order } from '../domain';
import { money } from '../config';
import { routes } from '../i18n';
import type { StandingCandidate } from '../subscriptions';
import { firstName } from './format';

// "On my way" for home delivery, "ready" for pickup.
export function onTheWay(o: Pick<Order, 'name' | 'lang' | 'delivery'>) {
  const first = firstName(o.name);
  if (o.lang === 'en')
    return o.delivery
      ? `Hi ${first}! It’s Víctor, from Molla. I’m leaving now with your order; I’ll be there in about 15 minutes.`
      : `Hi ${first}! It’s Víctor, from Molla. Your order is ready to pick up.`;
  const ca = o.lang === 'ca';
  if (o.delivery)
    return ca
      ? `Hola, ${first}! Sóc el Víctor, de Molla. Surto ara amb la teva comanda; arribo en uns 15 minuts.`
      : `¡Hola, ${first}! Soy Víctor, de Molla. Salgo ahora con tu pedido; llego en unos 15 minutos.`;
  return ca
    ? `Hola, ${first}! Sóc el Víctor, de Molla. La teva comanda ja està a punt per recollir.`
    : `¡Hola, ${first}! Soy Víctor, de Molla. Tu pedido ya está listo para recoger.`;
}

// The pa fix offer for someone who already ordered: their language, their
// first name and the sign-up link.
export function offerStanding(c: StandingCandidate, origin: string) {
  const first = firstName(c.name);
  const link = new URL(routes.standing[c.lang], origin).href;
  if (c.lang === 'en')
    return `Hi ${first}! It’s Víctor, from Molla. I’m setting up bread for regular customers: I keep your loaf for you every week, bring it to your home and you pay when you get it. If one week you don’t want it, skip it with one click. Shall I sign you up? Here it is: ${link}`;
  return c.lang === 'ca'
    ? `Hola, ${first}! Sóc el Víctor, de Molla. Estic organitzant el pa per a clients fixos: et guardo el teu pa cada setmana, te’l porto a casa i el pagues en rebre’l. Si una setmana no el vols, el saltes amb un clic. T’hi apunto? Aquí ho tens: ${link}`
    : `¡Hola, ${first}! Soy Víctor, de Molla. Estoy organizando el pan para clientes fijos: te guardo tu hogaza cada semana, te la llevo a casa y la pagas al recibirla. Si una semana no la quieres, la saltas con un clic. ¿Te apunto? Aquí lo tienes: ${link}`;
}

// What to paste back to whoever ordered by WhatsApp or Instagram: the code,
// every item with its price, the delivery fee and what to pay.
export function orderMessage(o: Order) {
  return [
    `Pedido - ${o.code}`,
    '',
    ...orderItems(o).map(
      (i) => `${i.quantity} × ${i.name} · ${money(i.quantity * i.unitPrice)}`,
    ),
    ...(o.delivery && o.shipping ? [`Envío · ${money(o.shipping)}`] : []),
    '',
    `Total a pagar: ${money(o.total)}`,
  ].join('\n');
}
