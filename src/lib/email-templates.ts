import { brand, money } from './config';
import { standingLines } from './standing-items';
import {
  bakeStandingDay,
  giftCroissants,
  hasMailbox,
  standingDayOf,
  type StandingDay,
  orderSummary,
  type Lang,
  onCard,
  paidOnline,
  type Order,
  type Subscription,
} from './domain';
import { townById, windowFor } from './delivery';
import { localeOf, toLang } from './messages';
import { routes, standingFrequency, standingWords, ui } from './i18n';
// Email clients ignore stylesheets and web fonts unevenly: inline styles,
// table layout, hosted PNGs and system-font fallbacks for everything.
export const c = {
  tile: '#1b3a9f',
  tileDeep: '#122874',
  crumb: '#f7f1e8',
  linen: '#e8e2d5',
  ink: '#131b31',
  muted: '#545b6c',
  line: '#d9d3c7',
  orange: '#ff7a2e',
};
export const display = "'Bricolage Grotesque','Arial Narrow',Arial,sans-serif";
export const body = "'Archivo','Helvetica Neue',Helvetica,Arial,sans-serif";
export const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        ch
      ]!,
  );
// Resolved against the site URL, which may include a base path.
export const asset = (path: string) => {
  const base = brand.site || 'https://www.mollapa.com';
  return new URL(
    path.replace(/^\//, ''),
    base.endsWith('/') ? base : `${base}/`,
  ).href;
};
export const pickupDay = (iso: string, lang: Lang = 'es') => {
  const text = new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
// Inside a sentence: lowercase in Catalan and Spanish, capitalised in English.
export const dayInSentence = (iso: string, lang: Lang) => {
  const day = pickupDay(iso, lang);
  return lang === 'en' ? day : day.toLowerCase();
};
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const langOf = (o: Order): Lang => toLang(o.lang);
const privacyPath = routes.privacy;
// Catalan dates read "dissabte, 26 de setembre"; after "el" they stay lowercase.
// English weekdays and months keep their capital: "Saturday 26 September".
const onDay = (o: Order) => dayInSentence(o.pickupDate, langOf(o));
// Delivery orders show the street under the town; pickup orders the note.
// The pa fix day of an order: from its bake (Saturday if the date is odd).
const orderDay = (o: Order): StandingDay =>
  bakeStandingDay(o.pickupDate) ?? 'sat';
const where = (o: Order) =>
  o.delivery?.address
    ? `${o.pickupAddress}, ${o.delivery.address}`
    : o.pickupAddress;
const copy = {
  es: {
    footer: 'Pan y bollería por encargo',
    privacy: 'Privacidad y condiciones',
    subject: (o: Order) => `Reserva ${o.code} · Tu pedido del ${onDay(o)}`,
    hello: 'Hola',
    confirmed: 'Reserva confirmada',
    heading: 'Tu pedido ya tiene tu nombre',
    intro: (o: Order) =>
      `Todo hecho a mano en Santa Coloma de Cervelló, sin prisas. Nos vemos el ${onDay(o)}.`,
    code: 'Código de recogida',
    codeHint: 'Dilo o enséñalo al recoger.',
    order: 'Tu pedido',
    total: 'Total',
    payLater: 'pago al recoger',
    payOnDelivery: 'pago al recibirlo',
    paidCard: 'pagado con tarjeta',
    cardAuto: 'se cobra en tu tarjeta al cerrar los pedidos',
    bizumLater: 'pago con Bizum al recoger',
    bizumOnDelivery: 'pago con Bizum al recibirlo',
    reminderPaidPickup:
      'Ven dentro de la franja con tu código. Ya está pagado.',
    reminderPaidDelivery:
      'Te lo llevo a casa dentro de la franja. Ya está pagado.',
    refunded: 'Te devuelvo el importe a la tarjeta (tarda unos días en verse).',
    shipping: 'envío',
    freeShipping: 'envío gratis',
    discount: 'descuento',
    when: 'Cuándo',
    where: 'Dónde',
    pickupNote:
      'Te espero delante del Mercat de la Muntanyeta, en Sant Boi de Llobregat.',
    deliveryNote:
      'Te lo llevo a casa dentro de la franja. Si necesito confirmar algo, te escribo por WhatsApp.',
    changes:
      '¿Cambios o no puedes venir? Responde a este email con tu código antes del cierre de pedidos y tu pedido pasará a otra persona.',
    changesText: (contact: string) =>
      `¿Cambios o no puedes venir? Responde a este email${contact ? ` o escribe a ${contact}` : ''} con tu código antes del cierre de pedidos.`,
    channel:
      'Si quieres enterarte de la próxima hornada, sigue el canal de WhatsApp.',
    channelButton: 'Seguir el canal →',
    cancelNote:
      '¿No vas a poder recibirlo? Cancela el pedido con un clic hasta el cierre de pedidos de la hornada, a las 20:00, sin dar explicaciones.',
    cancelLink: 'Cancelar el pedido →',
    fixCta: '¿Lo quieres cada semana? Pan fijo:',
    standingKicker: 'Pan fijo',
    standingHeading: (name: string) => `${name}, esta semana te toca pan.`,
    standingIntro: (day: StandingDay) =>
      `Ya tienes reservado tu pan fijo del ${standingWords.es.day[day]}. Si esa semana no lo quieres, sáltalo con un clic hasta el cierre de pedidos (${standingWords.es.closes[day]}, a las 20:00): no pasa nada y seguirás con tu pan fijo.`,
    skipLink: 'Saltar esta semana →',
    manageLink: 'Gestionar mi pan fijo: pausar o darme de baja',
    standingSubject: (o: Order) =>
      `Tu pan fijo del ${onDay(o)} · código ${o.code}`,
    welcomeSubject: 'Ya tienes tu pan fijo',
    welcomeKicker: 'Pan fijo',
    welcomeHeading: (name: string) => `Bienvenido, ${name}.`,
    welcomeIntro: (first: string) =>
      first
        ? `Tu primera entrega es el ${first}. Desde ahí, cada semana preparo tu pan sin que tengas que reservar nada.`
        : 'Empezarás con la próxima hornada de tu día. Desde ahí, cada semana preparo tu pan sin que tengas que reservar nada.',
    welcomeButton: 'Gestionar mi pan fijo →',
    welcomeHow: (day: StandingDay) =>
      `Cuando quieras, desde ese enlace puedes saltar una semana, pausarlo o darte de baja con un solo clic. Cada semana te aviso por email, y tienes hasta ${standingWords.es.until[day]} a las 20:00 para saltar la entrega.`,
    payHow: {
      cash: 'Pagas cada entrega al recibirla, en efectivo o con Bizum.',
      card: (card: string) =>
        `Pagas con tarjeta (${card}): cada entrega se cobra sola cuando cierro los pedidos. Si la saltas antes, no se cobra nada.`,
    },
    paying: 'Pago',
    changedSubject: 'He cambiado tu pan fijo',
    changedHeading: 'Tu pan fijo, cambiado.',
    changedIntro:
      'Así queda a partir de ahora. Si algo no cuadra, responde a este email.',
    chargeSubject: 'No he podido cobrar tu pan fijo',
    chargeHeading: 'Tu tarjeta no ha pasado.',
    chargeIntro: (total: string) =>
      `No he podido cobrar ${total} de tu pan fijo. No pasa nada: te lo preparo igual y me lo pagas al recibirlo, en efectivo o con Bizum. Para las próximas, vuelve a poner tu tarjeta desde este enlace.`,
    chargeButton: 'Actualizar mi tarjeta →',
    plan: 'Tu pan fijo',
    frequency: 'Frecuencia',
    weekly: 'Cada sábado',
    biweekly: 'Un sábado sí y otro no',
    fullSubject: 'Esta semana no hemos podido reservar tu pan fijo',
    fullHeading: 'Esta semana, sin pan fijo.',
    fullIntro:
      'La hornada de esta semana se ha completado y no ha quedado sitio para tu pedido. No se te cobra nada y tu pan fijo sigue activo: la semana que viene lo volveremos a preparar.',
    thanks: 'Gracias por reservar,',
    reminderSubject: (o: Order) =>
      `Recordatorio · Tu pedido del ${onDay(o)} (${o.code})`,
    reminderKicker: 'Recordatorio',
    reminderHeading: (o: Order) =>
      `${firstName(o.name)}, tu pedido sale del horno el ${onDay(o)}.`,
    reminderIntro: 'Ven dentro de la franja con tu código. Se paga al recoger.',
    reminderDelivery:
      'Te lo llevo a casa dentro de la franja. Se paga al recibirlo.',
    reminderCancel:
      '¿Al final no puedes venir? Responde a este email cuanto antes: así no se desperdicia nada.',
    toPay: 'A pagar al recoger',
    cancelledSubject: (o: Order) => `Pedido ${o.code} cancelado · ${onDay(o)}`,
    cancelledKicker: 'Pedido cancelado',
    cancelledHeading: (o: Order) =>
      `Lo siento, ${firstName(o.name)}: esta vez no podré preparar tu pedido.`,
    cancelledIntro: (o: Order) =>
      `He tenido que cancelar tu pedido del ${onDay(o)}. Ha surgido un imprevisto y no puedo prepararlo. No tienes que hacer nada ni se te cobra nada. Disculpa las molestias.`,
    cancelledNext:
      'Me encantaría hornear para ti en la próxima hornada: puedes reservar ya.',
    cancelledButton: 'Reservar para la próxima hornada →',
    cancelledStanding:
      'Tu pan fijo sigue activo: no tienes que hacer nada y la próxima entrega llegará como siempre.',
    cancelledReply: 'Si tienes cualquier duda, responde a este email.',
    waitlistSubject: 'Confirma tu aviso de nuevas hornadas',
    waitlistHeading: 'Un clic y te aviso.',
    waitlistIntro:
      'Alguien (esperamos que tú) ha pedido recibir un email cuando abra una nueva hornada de Molla. Confírmalo con el botón. Si no fuiste tú, ignora este mensaje y no te escribiremos más.',
    waitlistButton: 'Confirmar el aviso →',
    waitlistUnsubscribe: 'Darme de baja',
    giftInvited:
      '🎁 Vienes invitado: con este pedido tienes un croissant de regalo.',
    giftEarned: (n: number) =>
      `🎁 Por haber invitado a ${n === 1 ? 'un vecino' : `${n} vecinos`}, este pedido incluye ${n === 1 ? 'un croissant' : `${n} croissants`} de regalo.`,
    inviteH: 'Invita a un vecino',
    inviteP:
      'Con su primer pedido tendrá un croissant de regalo, y tú otro en tu siguiente pedido cuando se lo entregue. Este es tu enlace:',
    inviteButton: 'Enviar la invitación por WhatsApp →',
    inviteMessage:
      'Te invito a probar el pan de Molla, un obrador de Santa Coloma de Cervelló: fermentación lenta y te lo llevan a casa. Con tu primer pedido tienes un croissant de regalo: ',
  },
  ca: {
    footer: 'Pa i brioixeria per encàrrec',
    privacy: 'Privacitat i condicions',
    subject: (o: Order) => `Reserva ${o.code} · La teva comanda de ${onDay(o)}`,
    hello: 'Hola',
    confirmed: 'Reserva confirmada',
    heading: 'La teva comanda ja té el teu nom',
    intro: (o: Order) =>
      `Tot fet a mà a Santa Coloma de Cervelló, sense presses. Ens veiem ${onDay(o)}.`,
    code: 'Codi de recollida',
    codeHint: 'Digues-lo o ensenya’l en recollir.',
    order: 'La teva comanda',
    total: 'Total',
    payLater: 'pagament en recollir',
    payOnDelivery: 'pagament en rebre-la',
    paidCard: 'pagat amb targeta',
    cardAuto: 'es cobra a la teva targeta en tancar les comandes',
    bizumLater: 'pagament amb Bizum en recollir',
    bizumOnDelivery: 'pagament amb Bizum en rebre-la',
    reminderPaidPickup:
      'Vine dins de la franja amb el teu codi. Ja està pagada.',
    reminderPaidDelivery:
      'Te la porto a casa dins de la franja. Ja està pagada.',
    refunded: 'Et retorno l’import a la targeta (triga uns dies a veure’s).',
    shipping: 'enviament',
    freeShipping: 'enviament gratis',
    discount: 'descompte',
    when: 'Quan',
    where: 'On',
    pickupNote:
      'T’espero davant del Mercat de la Muntanyeta, a Sant Boi de Llobregat.',
    deliveryNote:
      'Te la porto a casa dins de la franja. Si he de confirmar alguna cosa, t’escric per WhatsApp.',
    changes:
      'Canvis o no pots venir? Respon aquest correu amb el teu codi abans del tancament de comandes i la teva comanda passarà a una altra persona.',
    changesText: (contact: string) =>
      `Canvis o no pots venir? Respon aquest correu${contact ? ` o escriu a ${contact}` : ''} amb el teu codi abans del tancament de comandes.`,
    channel:
      'Si vols assabentar-te de la propera fornada, segueix el canal de WhatsApp.',
    channelButton: 'Segueix el canal →',
    cancelNote:
      'No la podràs rebre? Cancel·la la comanda amb un clic fins al tancament de comandes de la fornada, a les 20:00, sense donar explicacions.',
    cancelLink: 'Cancel·lar la comanda →',
    fixCta: 'El vols cada setmana? Pa fix:',
    standingKicker: 'Pa fix',
    standingHeading: (name: string) => `${name}, aquesta setmana et toca pa.`,
    standingIntro: (day: StandingDay) =>
      `Ja tens reservat el teu pa fix del ${standingWords.ca.day[day]}. Si aquella setmana no el vols, salta’l amb un clic fins al tancament de comandes (${standingWords.ca.closes[day]}, a les 20:00): no passa res i continuaràs amb el teu pa fix.`,
    skipLink: 'Saltar aquesta setmana →',
    manageLink: 'Gestionar el meu pa fix: pausar-lo o donar-me de baixa',
    standingSubject: (o: Order) =>
      `El teu pa fix de ${onDay(o)} · codi ${o.code}`,
    welcomeSubject: 'Ja tens el teu pa fix',
    welcomeKicker: 'Pa fix',
    welcomeHeading: (name: string) => `Benvingut, ${name}.`,
    welcomeIntro: (first: string) =>
      first
        ? `La teva primera entrega és ${first}. A partir d’aquí, cada setmana et preparo el pa sense que hagis de reservar res.`
        : 'Començaràs amb la propera fornada del teu dia. A partir d’aquí, cada setmana et preparo el pa sense que hagis de reservar res.',
    welcomeButton: 'Gestionar el meu pa fix →',
    welcomeHow: (day: StandingDay) =>
      `Quan vulguis, des d’aquest enllaç pots saltar una setmana, pausar-lo o donar-te de baixa amb un sol clic. Cada setmana t’aviso per correu, i tens fins ${standingWords.ca.until[day]} a les 20:00 per saltar l’entrega.`,
    payHow: {
      cash: 'Pagues cada entrega en rebre-la, en efectiu o amb Bizum.',
      card: (card: string) =>
        `Pagues amb targeta (${card}): cada entrega es cobra sola quan tanco les comandes. Si la saltes abans, no es cobra res.`,
    },
    paying: 'Pagament',
    changedSubject: 'He canviat el teu pa fix',
    changedHeading: 'El teu pa fix, canviat.',
    changedIntro:
      'Així queda a partir d’ara. Si alguna cosa no quadra, respon aquest correu.',
    chargeSubject: 'No he pogut cobrar el teu pa fix',
    chargeHeading: 'La teva targeta no ha passat.',
    chargeIntro: (total: string) =>
      `No he pogut cobrar ${total} del teu pa fix. No passa res: te’l preparo igualment i me’l pagues en rebre’l, en efectiu o amb Bizum. Per a les properes, torna a posar la targeta des d’aquest enllaç.`,
    chargeButton: 'Actualitzar la targeta →',
    plan: 'El teu pa fix',
    frequency: 'Freqüència',
    weekly: 'Cada dissabte',
    biweekly: 'Un dissabte sí i un altre no',
    fullSubject: 'Aquesta setmana no hem pogut reservar el teu pa fix',
    fullHeading: 'Aquesta setmana, sense pa fix.',
    fullIntro:
      'La fornada d’aquesta setmana s’ha completat i no ha quedat lloc per a la teva comanda. No se’t cobra res i el teu pa fix continua actiu: la setmana vinent el tornarem a preparar.',
    thanks: 'Gràcies per reservar,',
    reminderSubject: (o: Order) =>
      `Recordatori · La teva comanda de ${onDay(o)} (${o.code})`,
    reminderKicker: 'Recordatori',
    reminderHeading: (o: Order) =>
      `${firstName(o.name)}, la teva comanda surt del forn ${onDay(o)}.`,
    reminderIntro:
      'Vine dins de la franja amb el teu codi. Es paga en recollir.',
    reminderDelivery:
      'Te la porto a casa dins de la franja. Es paga en rebre-la.',
    reminderCancel:
      'Al final no pots venir? Respon aquest correu com més aviat millor: així no es malbarata res.',
    toPay: 'A pagar en recollir',
    cancelledSubject: (o: Order) =>
      `Comanda ${o.code} cancel·lada · ${onDay(o)}`,
    cancelledKicker: 'Comanda cancel·lada',
    cancelledHeading: (o: Order) =>
      `Ho sento, ${firstName(o.name)}: aquesta vegada no podré preparar la teva comanda.`,
    cancelledIntro: (o: Order) =>
      `He hagut de cancel·lar la teva comanda de ${onDay(o)}. Ha sorgit un imprevist i no la puc preparar. No has de fer res ni se’t cobra res. Disculpa les molèsties.`,
    cancelledNext:
      'M’encantaria fornejar per a tu a la propera fornada: ja pots reservar.',
    cancelledButton: 'Reservar per a la propera fornada →',
    cancelledStanding:
      'El teu pa fix continua actiu: no has de fer res i la propera entrega arribarà com sempre.',
    cancelledReply: 'Si tens qualsevol dubte, respon aquest correu.',
    waitlistSubject: 'Confirma l’avís de noves fornades',
    waitlistHeading: 'Un clic i t’aviso.',
    waitlistIntro:
      'Algú (esperem que tu) ha demanat rebre un correu quan obri una nova fornada de Molla. Confirma-ho amb el botó. Si no has estat tu, ignora aquest missatge i no t’escriurem més.',
    waitlistButton: 'Confirmar l’avís →',
    waitlistUnsubscribe: 'Donar-me de baixa',
    giftInvited:
      '🎁 Vens convidat: amb aquesta comanda tens un croissant de regal.',
    giftEarned: (n: number) =>
      `🎁 Per haver convidat ${n === 1 ? 'un veí' : `${n} veïns`}, aquesta comanda inclou ${n === 1 ? 'un croissant' : `${n} croissants`} de regal.`,
    inviteH: 'Convida un veí',
    inviteP:
      'Amb la seva primera comanda tindrà un croissant de regal, i tu un altre a la teva propera comanda quan l’hi entregui. Aquest és el teu enllaç:',
    inviteButton: 'Enviar la invitació per WhatsApp →',
    inviteMessage:
      'Et convido a provar el pa de Molla, un obrador de Santa Coloma de Cervelló: fermentació lenta i te’l porten a casa. Amb la primera comanda tens un croissant de regal: ',
  },
  en: {
    footer: 'Bread and pastries made to order',
    privacy: 'Privacy and terms',
    subject: (o: Order) => `Order ${o.code} · Your order for ${onDay(o)}`,
    hello: 'Hi',
    confirmed: 'Order confirmed',
    heading: 'Your order has your name on it',
    intro: (o: Order) =>
      `All handmade in Santa Coloma de Cervelló, without hurry. See you on ${onDay(o)}.`,
    code: 'Pickup code',
    codeHint: 'Say it or show it when you pick up.',
    order: 'Your order',
    total: 'Total',
    payLater: 'pay on pickup',
    payOnDelivery: 'pay on delivery',
    paidCard: 'paid by card',
    cardAuto: 'charged to your card when orders close',
    bizumLater: 'pay with Bizum on pickup',
    bizumOnDelivery: 'pay with Bizum on delivery',
    reminderPaidPickup:
      'Come within the slot with your code. It’s already paid.',
    reminderPaidDelivery:
      'I’ll bring it to your home within the slot. It’s already paid.',
    refunded:
      'I’m refunding the amount to your card (it takes a few days to show).',
    shipping: 'delivery',
    freeShipping: 'free delivery',
    discount: 'discount',
    when: 'When',
    where: 'Where',
    pickupNote:
      'I’ll be in front of the Mercat de la Muntanyeta, in Sant Boi de Llobregat.',
    deliveryNote:
      'I’ll bring it to your home within the slot. If I need to confirm anything, I’ll message you on WhatsApp.',
    changes:
      'Changes, or can’t make it? Reply to this email with your code before orders close and your order will go to someone else.',
    changesText: (contact: string) =>
      `Changes, or can’t make it? Reply to this email${contact ? ` or write to ${contact}` : ''} with your code before orders close.`,
    channel:
      'If you want to hear about the next bake, follow the WhatsApp channel.',
    channelButton: 'Follow the channel →',
    cancelNote:
      'Won’t be able to receive it? Cancel the order with one click until the bake’s orders close, at 20:00, with no explanation needed.',
    cancelLink: 'Cancel the order →',
    fixCta: 'Want it every week? Weekly bread:',
    standingKicker: 'Weekly bread',
    standingHeading: (name: string) =>
      `${name}, there’s bread for you this week.`,
    standingIntro: (day: StandingDay) =>
      `Your ${standingWords.en.day[day]} weekly bread is reserved. If you don’t want it that week, skip it with one click until orders close (${standingWords.en.closes[day]}, at 20:00): no problem, and your weekly bread carries on.`,
    skipLink: 'Skip this week →',
    manageLink: 'Manage my weekly bread: pause or cancel',
    standingSubject: (o: Order) =>
      `Your weekly bread for ${onDay(o)} · code ${o.code}`,
    welcomeSubject: 'Your weekly bread is set up',
    welcomeKicker: 'Weekly bread',
    welcomeHeading: (name: string) => `Welcome, ${name}.`,
    welcomeIntro: (first: string) =>
      first
        ? `Your first delivery is on ${first}. From then on, every week I make your bread without you having to order anything.`
        : 'You’ll start with the next bake of your day. From then on, every week I make your bread without you having to order anything.',
    welcomeButton: 'Manage my weekly bread →',
    welcomeHow: (day: StandingDay) =>
      `Whenever you like, from that link you can skip a week, pause it or cancel with a single click. I’ll email you every week, and you have until ${standingWords.en.until[day]} at 20:00 to skip the delivery.`,
    payHow: {
      cash: 'You pay for each delivery when you get it, in cash or with Bizum.',
      card: (card: string) =>
        `You pay by card (${card}): each delivery is charged on its own when I close orders. If you skip it before then, nothing is charged.`,
    },
    paying: 'Payment',
    changedSubject: 'I’ve changed your weekly bread',
    changedHeading: 'Your weekly bread, changed.',
    changedIntro:
      'This is how it stands from now on. If something looks wrong, reply to this email.',
    chargeSubject: 'I couldn’t charge your weekly bread',
    chargeHeading: 'Your card didn’t go through.',
    chargeIntro: (total: string) =>
      `I couldn’t charge ${total} for your weekly bread. No problem: I’ll make it anyway and you can pay when you get it, in cash or with Bizum. For the next ones, add your card again from this link.`,
    chargeButton: 'Update my card →',
    plan: 'Your weekly bread',
    frequency: 'Frequency',
    weekly: 'Every Saturday',
    biweekly: 'Every other Saturday',
    fullSubject: 'This week we couldn’t reserve your weekly bread',
    fullHeading: 'No weekly bread this week.',
    fullIntro:
      'This week’s bake filled up and there was no room left for your order. You are not charged anything and your weekly bread stays active: we’ll make it again next week.',
    thanks: 'Thanks for ordering,',
    reminderSubject: (o: Order) =>
      `Reminder · Your order for ${onDay(o)} (${o.code})`,
    reminderKicker: 'Reminder',
    reminderHeading: (o: Order) =>
      `${firstName(o.name)}, your order comes out of the oven on ${onDay(o)}.`,
    reminderIntro: 'Come within the slot with your code. Pay on pickup.',
    reminderDelivery:
      'I’ll bring it to your home within the slot. Pay on delivery.',
    reminderCancel:
      'Can’t make it after all? Reply to this email as soon as possible: that way nothing goes to waste.',
    toPay: 'To pay on pickup',
    cancelledSubject: (o: Order) => `Order ${o.code} cancelled · ${onDay(o)}`,
    cancelledKicker: 'Order cancelled',
    cancelledHeading: (o: Order) =>
      `I’m sorry, ${firstName(o.name)}: this time I won’t be able to make your order.`,
    cancelledIntro: (o: Order) =>
      `I’ve had to cancel your order for ${onDay(o)}. Something unexpected came up and I can’t make it. You don’t need to do anything and you are not charged anything. Sorry for the inconvenience.`,
    cancelledNext:
      'I’d love to bake for you in the next bake: you can order now.',
    cancelledButton: 'Order for the next bake →',
    cancelledStanding:
      'Your weekly bread stays active: you don’t need to do anything and the next delivery will arrive as usual.',
    cancelledReply: 'If you have any questions, reply to this email.',
    waitlistSubject: 'Confirm your new bake notices',
    waitlistHeading: 'One click and I’ll let you know.',
    waitlistIntro:
      'Someone (hopefully you) asked to receive an email when a new Molla bake opens. Confirm it with the button. If it wasn’t you, ignore this message and we won’t write again.',
    waitlistButton: 'Confirm the notice →',
    waitlistUnsubscribe: 'Unsubscribe',
    giftInvited: '🎁 You were invited: this order comes with a free croissant.',
    giftEarned: (n: number) =>
      `🎁 For inviting ${n === 1 ? 'a neighbour' : `${n} neighbours`}, this order includes ${n === 1 ? 'a free croissant' : `${n} free croissants`}.`,
    inviteH: 'Invite a neighbour',
    inviteP:
      'With their first order they get a free croissant, and you get another with your next order once I deliver theirs. This is your link:',
    inviteButton: 'Send the invitation on WhatsApp →',
    inviteMessage:
      'Try the bread from Molla, a small bakery in Santa Coloma de Cervelló: slow fermentation and they bring it to your door. Your first order comes with a free croissant: ',
  },
};

// `extra` adds a footer line, such as the unsubscribe link of the funnel emails.
export function layout(
  lang: Lang,
  preheader: string,
  content: string,
  extra = '',
) {
  const t = copy[lang];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,700..800&family=Archivo:wght@400;600&display=swap" rel="stylesheet">
<title>${esc(brand.name)}</title>
<style>
  @media (max-width:620px){
    .card{border-radius:0!important}
    .pad{padding-left:24px!important;padding-right:24px!important}
    .h1{font-size:34px!important}
    .code{font-size:34px!important}
    .row td{display:block!important;width:auto!important;padding-bottom:2px!important}
  }
  a{color:${c.tile}}
</style>
</head>
<body style="margin:0;padding:0;background:${c.linen};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.linen};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${c.crumb};border-radius:16px;overflow:hidden;">
<tr><td class="pad" style="background:${c.tile};padding:28px 40px;">
  <a href="${asset('/')}" style="text-decoration:none;"><img src="${asset('/email/molla-crema.png')}" width="120" height="40" alt="molla." style="display:block;border:0;width:120px;height:40px;color:${c.crumb};font-family:${display};font-size:32px;font-weight:800;"></a>
</td></tr>
${content}
<tr><td class="pad" style="background:${c.tileDeep};padding:28px 40px;font-family:${body};font-size:13px;line-height:1.6;color:${c.crumb};">
  <strong style="font-family:${display};font-size:18px;">molla.</strong><br>
  ${t.footer} · ${esc(brand.town)}<br>
  ${brand.contact ? `<a href="mailto:${esc(brand.contact)}" style="color:${c.crumb};">${esc(brand.contact)}</a> · ` : ''}<a href="${asset(privacyPath[lang])}" style="color:${c.crumb};">${t.privacy}</a>${extra ? `<br>${extra}` : ''}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function details(rows: [string, string][]) {
  return rows
    .map(
      ([label, value], i) =>
        `<tr class="row"><td width="120" valign="top" style="padding:12px 0;${i ? `border-top:1px solid ${c.line};` : ''}font-family:${body};font-size:13px;color:${c.muted};">${label}</td><td valign="top" style="padding:12px 0;${i ? `border-top:1px solid ${c.line};` : ''}font-family:${body};font-size:16px;line-height:1.45;color:${c.ink};">${value}</td></tr>`,
    )
    .join('');
}

export function button(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${c.tile};border-radius:999px;"><a href="${href}" style="display:inline-block;padding:14px 26px;font-family:${body};font-size:15px;font-weight:600;color:${c.crumb};text-decoration:none;border-radius:999px;">${label}</a></td></tr></table>`;
}

// Private one-click links. The page that opens asks for a confirming click,
// so a mail scanner that follows the link cannot cancel anything.
export const cancelUrl = (o: Order) =>
  o.cancelToken
    ? asset(`/comanda?token=${o.cancelToken}&lang=${langOf(o)}`)
    : '';
export const manageUrl = (token: string, lang: Lang) =>
  asset(`/subscripcio?token=${token}&lang=${lang}`);

// "Convida un veí": the buyer's personal invite link and a ready WhatsApp text.
export const inviteUrl = (code: string, lang: Lang) =>
  asset(
    `${routes.home[lang]}?ref=${code}&utm_source=referral&utm_campaign=convida`,
  );
export const inviteWhatsapp = (code: string, lang: Lang) =>
  `https://wa.me/?text=${encodeURIComponent(copy[lang].inviteMessage + inviteUrl(code, lang))}`;
const giftLines = (o: Order) => {
  const t = copy[langOf(o)];
  return [
    o.invited ? t.giftInvited : '',
    o.referralGifts ? t.giftEarned(o.referralGifts) : '',
  ].filter(Boolean);
};
// Gifts this order carries and the buyer's own invite link.
export function inviteBlock(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  const gifts = giftLines(o)
    .map(
      (g) =>
        `<p style="margin:0 0 10px;font-family:${body};font-size:16px;font-weight:600;line-height:1.5;color:${c.tile};">${esc(g)}</p>`,
    )
    .join('');
  const invite = o.referralCode
    ? `<h2 style="margin:${gifts ? '18px' : '0'} 0 6px;font-family:${display};font-size:22px;line-height:1.15;font-weight:800;color:${c.ink};">${esc(t.inviteH)}</h2>
  <p style="margin:0 0 6px;font-family:${body};font-size:15px;line-height:1.6;color:${c.muted};">${esc(t.inviteP)}</p>
  <p style="margin:0 0 14px;font-family:${body};font-size:15px;"><a href="${esc(inviteUrl(o.referralCode, lang))}" style="color:${c.tile};font-weight:600;">${esc(inviteUrl(o.referralCode, lang).replace(/^https?:\/\//, ''))}</a></p>
  ${button(esc(inviteWhatsapp(o.referralCode, lang)), t.inviteButton)}`
    : '';
  if (!gifts && !invite) return '';
  return `<tr><td class="pad" style="padding:24px 40px 4px;">${gifts}${invite}</td></tr>`;
}
const inviteText = (o: Order) => {
  const t = copy[langOf(o)];
  const lines = giftLines(o);
  if (o.referralCode)
    lines.push(
      `${t.inviteH}. ${t.inviteP} ${inviteUrl(o.referralCode, langOf(o))}`,
    );
  return lines.length ? `\n${lines.join('\n')}\n` : '';
};

// « (envío 1,50 €)» or « (envío gratis)» after a home delivery's total.
// Orders made before the fee existed say nothing.
export function shippingNote(o: Order) {
  const t = copy[langOf(o)];
  const parts = [
    ...(!o.delivery || o.shipping === undefined
      ? []
      : [o.shipping ? `${t.shipping} ${money(o.shipping)}` : t.freeShipping]),
    // A discount the owner set from the panel.
    ...(o.discount ? [`${t.discount} −${money(o.discount)}`] : []),
  ];
  return parts.length ? ` (${parts.join(', ')})` : '';
}

export function confirmationSubject(o: Order) {
  const t = copy[langOf(o)];
  return o.subscription ? t.standingSubject(o) : t.subject(o);
}

export function confirmationText(o: Order) {
  const t = copy[langOf(o)];
  return `${t.hello} ${firstName(o.name)},

${o.subscription ? t.standingHeading(firstName(o.name)) : `${t.heading}. ${t.confirmed}.`}

${t.code}: ${o.code}
${orderSummary(o)} — ${money(o.total)}${shippingNote(o)} (${payWord(o)})

${t.when}: ${pickupDay(o.pickupDate, langOf(o))}, ${windowFor(o.pickupWindow, langOf(o))}
${t.where}: ${where(o)}
${o.delivery ? t.deliveryNote : t.pickupNote}
${inviteText(o)}

${
  o.subscription
    ? `${t.standingIntro(orderDay(o))}\n${t.skipLink} ${cancelUrl(o)}\n${t.manageLink}: ${manageUrl(o.subscription.token, langOf(o))}`
    : o.cancelToken
      ? `${t.cancelNote}\n${cancelUrl(o)}`
      : t.changesText(brand.contact)
}${o.subscription ? '' : `\n${t.fixCta} ${asset(routes.standing[langOf(o)])}`}
${brand.whatsappChannel ? `\n${t.channel} ${brand.whatsappChannel}\n` : ''}
${t.thanks}
${brand.name}`;
}

// Code, order details and map: shared by the confirmation and the reminder.
// How the order is paid, for the owner.
export function ownerPay(o: Order) {
  if (paidOnline(o)) return 'PAGADO con tarjeta';
  if (onCard(o)) return 'se cobra sola en su tarjeta al cierre';
  const when = o.delivery ? 'en la entrega' : 'al recoger';
  return o.payment?.method === 'bizum'
    ? `a cobrar por Bizum ${when}`
    : `a cobrar ${when}`;
}
// How the order is paid, in the customer's words.
function payWord(o: Order) {
  const t = copy[langOf(o)];
  if (paidOnline(o)) return t.paidCard;
  if (onCard(o)) return t.cardAuto;
  if (o.payment?.method === 'bizum')
    return o.delivery ? t.bizumOnDelivery : t.bizumLater;
  return o.delivery ? t.payOnDelivery : t.payLater;
}
function reminderLine(o: Order) {
  const t = copy[langOf(o)];
  // Charged at the close, before this email goes out.
  if (onCard(o))
    return o.delivery ? t.reminderPaidDelivery : t.reminderPaidPickup;
  return o.delivery ? t.reminderDelivery : t.reminderIntro;
}
function pickupBlock(o: Order, totalLabel: string) {
  const lang = langOf(o);
  const t = copy[lang];
  return `
<tr><td class="pad" style="padding:28px 40px 4px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:2px dashed ${c.tile};border-radius:12px;">
    <tr><td align="center" style="padding:20px 16px;">
      <p style="margin:0 0 6px;font-family:${body};font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${c.muted};">${t.code}</p>
      <p class="code" style="margin:0;font-family:${display};font-size:44px;line-height:1.1;font-weight:800;letter-spacing:.06em;color:${c.tile};">${esc(o.code)}</p>
      <p style="margin:6px 0 0;font-family:${body};font-size:13px;color:${c.muted};">${t.codeHint}</p>
    </td></tr>
  </table>
</td></tr>
<tr><td class="pad" style="padding:20px 40px 8px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    ${details([
      [t.order, esc(orderSummary(o, '\n')).replaceAll('\n', '<br>')],
      [
        t.total,
        `<strong>${money(o.total)}</strong>${esc(shippingNote(o))} · ${totalLabel}`,
      ],
      [
        t.when,
        `${esc(pickupDay(o.pickupDate, lang))}<br>${esc(windowFor(o.pickupWindow, lang))}`,
      ],
      [
        t.where,
        `${esc(o.pickupAddress)}${o.delivery?.address ? `<br>${esc(o.delivery.address)}` : ''}<br><span style="font-size:13px;color:${c.muted};">${esc(o.delivery ? t.deliveryNote : t.pickupNote)}</span>`,
      ],
    ])}
  </table>
</td></tr>`;
}

export function intro(kicker: string, heading: string, text: string) {
  return `
<tr><td class="pad" style="padding:44px 40px 8px;">
  <p style="margin:0 0 10px;font-family:${body};font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${c.tile};">${kicker}</p>
  <h1 class="h1" style="margin:0;font-family:${display};font-size:42px;line-height:1;font-weight:800;letter-spacing:-.02em;color:${c.ink};">${heading}</h1>
  <p style="margin:18px 0 0;font-family:${body};font-size:16px;line-height:1.6;color:${c.muted};">${text}</p>
</td></tr>`;
}

export function closing(button: string, note: string) {
  return `
<tr><td class="pad" style="padding:20px 40px 40px;">
  ${button}
  <p style="margin:28px 0 0;font-family:${body};font-size:14px;line-height:1.6;color:${c.muted};">${note}</p>
</td></tr>`;
}

export function confirmationHtml(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  const pay = payWord(o);
  const link = (href: string, label: string) =>
    `<a href="${esc(href)}" style="color:${c.tile};font-weight:600;">${esc(label)}</a>`;
  const channel = brand.whatsappChannel
    ? button(esc(brand.whatsappChannel), t.channelButton)
    : '';
  const ending = o.subscription
    ? closing(
        button(esc(cancelUrl(o)), t.skipLink),
        `${link(manageUrl(o.subscription.token, lang), t.manageLink)}${
          brand.whatsappChannel ? `<br><br>${esc(t.channel)}` : ''
        }`,
      )
    : closing(
        channel,
        `${o.cancelToken ? `${esc(t.cancelNote)}<br>${link(cancelUrl(o), t.cancelLink)}` : t.changes}<br><br>${esc(t.fixCta)} ${link(asset(routes.standing[lang]), asset(routes.standing[lang]).replace(/^https?:\/\//, ''))}${
          brand.whatsappChannel ? `<br><br>${esc(t.channel)}` : ''
        }`,
      );
  const content =
    (o.subscription
      ? intro(
          t.standingKicker,
          esc(t.standingHeading(firstName(o.name))),
          t.standingIntro(orderDay(o)),
        )
      : intro(
          t.confirmed,
          `${t.heading}, ${esc(firstName(o.name))}.`,
          esc(t.intro(o)),
        )) +
    pickupBlock(o, pay) +
    inviteBlock(o) +
    ending;
  return layout(
    lang,
    `${t.code} ${o.code} · ${pickupDay(o.pickupDate, lang)}, ${windowFor(o.pickupWindow, lang)} · ${o.pickupAddress}`,
    content,
  );
}

export function reminderSubject(o: Order) {
  return copy[langOf(o)].reminderSubject(o);
}

export function reminderText(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  return `${t.hello} ${firstName(o.name)},

${reminderLine(o)}

${t.code}: ${o.code}
${orderSummary(o)} — ${money(o.total)}${shippingNote(o)} (${payWord(o)})
${t.when}: ${pickupDay(o.pickupDate, lang)}, ${windowFor(o.pickupWindow, lang)}
${t.where}: ${where(o)}
${o.delivery ? t.deliveryNote : t.pickupNote}

${t.reminderCancel}

${brand.name}`;
}

export function reminderHtml(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  const content =
    intro(t.reminderKicker, esc(t.reminderHeading(o)), reminderLine(o)) +
    pickupBlock(o, onCard(o) ? t.paidCard : t.toPay.toLowerCase()) +
    closing('', t.reminderCancel);
  return layout(
    lang,
    `${o.code} · ${pickupDay(o.pickupDate, lang)}, ${windowFor(o.pickupWindow, lang)}`,
    content,
  );
}

// The baker cancelled the order from the panel (an unforeseen problem):
// apologise and point to the next bake, or reassure a pa fix customer.
export function cancelledByOwner(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  const subject = t.cancelledSubject(o);
  const next = o.subscription ? t.cancelledStanding : t.cancelledNext;
  const shop = asset(routes.home[lang]);
  const rows: [string, string][] = [
    [t.order, esc(orderSummary(o))],
    [
      t.when,
      esc(
        `${pickupDay(o.pickupDate, lang)}, ${windowFor(o.pickupWindow, lang)}`,
      ),
    ],
    // Paid by card: the refund goes out with the cancellation.
    ...(paidOnline(o)
      ? ([[t.total, esc(t.refunded)]] as [string, string][])
      : []),
  ];
  const content =
    intro(
      t.cancelledKicker,
      esc(t.cancelledHeading(o)),
      esc(t.cancelledIntro(o)),
    ) +
    `<tr><td class="pad" style="padding:20px 40px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${details(rows)}</table></td></tr>` +
    closing(
      o.subscription
        ? ''
        : `<p style="margin:0 0 16px;font-family:${body};font-size:16px;line-height:1.6;color:${c.ink};">${esc(next)}</p>${button(esc(shop), t.cancelledButton)}`,
      `${o.subscription ? `${esc(next)}<br><br>` : ''}${esc(t.cancelledReply)}`,
    );
  return {
    subject,
    html: layout(lang, `${o.code} · ${t.cancelledKicker}`, content),
    text: `${t.hello} ${firstName(o.name)},

${t.cancelledIntro(o)}

${t.order}: ${orderSummary(o)} (${o.code})
${t.when}: ${pickupDay(o.pickupDate, lang)}, ${windowFor(o.pickupWindow, lang)}

${next}${o.subscription ? '' : `\n${shop}`}

${t.cancelledReply}

${brand.name}`,
  };
}

export function waitlistConfirmation(
  lang: Lang,
  tokens: { confirm: string; unsubscribe: string },
) {
  const t = copy[lang];
  const confirmUrl = asset(`/alta?token=${tokens.confirm}&lang=${lang}`);
  const unsubscribeUrl = asset(
    `/baja?token=${tokens.unsubscribe}&lang=${lang}`,
  );
  const content =
    intro(t.waitlistSubject, t.waitlistHeading, t.waitlistIntro) +
    closing(
      button(esc(confirmUrl), t.waitlistButton),
      `<a href="${esc(unsubscribeUrl)}" style="color:${c.muted};">${t.waitlistUnsubscribe}</a>`,
    );
  return {
    subject: t.waitlistSubject,
    html: layout(lang, t.waitlistHeading, content),
    text: `${t.waitlistHeading}\n\n${t.waitlistIntro}\n\n${confirmUrl}\n\n${t.waitlistUnsubscribe}: ${unsubscribeUrl}\n\n${brand.name}`,
  };
}

// The owner always reads Spanish: « (envío 1,50 € incluido)».
const ownerShipping = (o: Order) =>
  o.delivery && o.shipping !== undefined
    ? o.shipping
      ? ` (envío ${money(o.shipping)} incluido)`
      : ' (envío gratis)'
    : '';

export function ownerSubject(o: Order) {
  return `Nueva reserva ${o.code}: ${orderSummary(o)} · ${o.name}`;
}

export function ownerText(o: Order) {
  return `Nueva reserva ${o.code}

${orderSummary(o)} — ${money(o.total)}${ownerShipping(o)} · ${ownerPay(o)}
Nombre: ${o.name}
Email: ${hasMailbox(o.email) ? o.email : 'sin email (avísale por WhatsApp)'}
Teléfono: ${o.phone}
${o.delivery ? 'Entrega a domicilio' : 'Recogida'}: ${pickupDay(o.pickupDate)}, ${o.pickupWindow}${
    o.delivery
      ? `
Dirección: ${where(o)}${
          o.delivery.notes
            ? `
Si no está: ${o.delivery.notes}`
            : ''
        }`
      : ''
  }
Canal: ${o.source}${giftCroissants(o) ? `\n${ownerGift(o)}` : ''}
Referencia interna: ${o.id}`;
}

// "Convida un veí": the gift croissants the baker adds to this order.
const ownerGift = (o: Order) => {
  const n = giftCroissants(o);
  const why = [
    o.invited ? 'viene invitado por otro cliente' : '',
    o.referralGifts
      ? `ha invitado a ${o.referralGifts} cliente${o.referralGifts > 1 ? 's' : ''} ya entregado${o.referralGifts > 1 ? 's' : ''}`
      : '',
  ]
    .filter(Boolean)
    .join(' y ');
  return `Regalo: ${n} croissant${n > 1 ? 's' : ''} sin cobrar (${why})`;
};

export function ownerHtml(o: Order) {
  const tel = o.phone.replace(/[^\d+]/g, '');
  const content = `
<tr><td class="pad" style="padding:40px 40px 8px;">
  <p style="margin:0 0 10px;font-family:${body};font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${c.tile};">Nueva reserva · ${esc(o.code)}</p>
  <h1 class="h1" style="margin:0;font-family:${display};font-size:38px;line-height:1.05;font-weight:800;color:${c.ink};">${esc(orderSummary(o, '\n')).replaceAll('\n', '<br>')}</h1>
  <p style="margin:12px 0 0;font-family:${body};font-size:16px;color:${c.muted};">${money(o.total)}${esc(ownerShipping(o))} ${esc(ownerPay(o))} · ${esc(pickupDay(o.pickupDate))}</p>
</td></tr>
<tr><td class="pad" style="padding:20px 40px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    ${details([
      ['Nombre', esc(o.name)],
      ['Teléfono', `<a href="tel:${esc(tel)}">${esc(o.phone)}</a>`],
      [
        'Email',
        hasMailbox(o.email)
          ? `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`
          : 'Sin email: avísale por WhatsApp',
      ],
      ...(o.delivery
        ? ([
            ['Entrega', esc(where(o))],
            ...(o.delivery.notes
              ? [['Si no está', esc(o.delivery.notes)]]
              : []),
          ] as [string, string][])
        : []),
      ['Canal', esc(o.source)],
      ...(giftCroissants(o)
        ? ([['Regalo', `<strong>${esc(ownerGift(o))}</strong>`]] as [
            string,
            string,
          ][])
        : []),
      ['Código', `<strong>${esc(o.code)}</strong>`],
    ])}
  </table>
</td></tr>`;
  return layout('es', `${o.name} · ${orderSummary(o)} · ${o.code}`, content);
}

// ---- Pa fix ---------------------------------------------------------------

const planRows = (sub: Subscription): [string, string][] => {
  const lang = sub.lang;
  const t = copy[lang];
  const items = standingLines(sub, lang);
  const where =
    sub.delivery === 'home'
      ? `${ui[lang].reserve.deliveryLabel(townById(sub.town)?.name ?? sub.town)}<br>${sub.address}`
      : brand.pickupLabel[lang];
  return [
    [t.plan, items.map(esc).join('<br>')],
    [t.frequency, standingFrequency(lang, sub.frequency, standingDayOf(sub))],
    [
      t.where,
      where.includes('<br>')
        ? where.split('<br>').map(esc).join('<br>')
        : esc(where),
    ],
  ];
};
// How a pa fix is paid, in a sentence.
const payLine = (sub: Subscription) => {
  const t = copy[sub.lang].payHow;
  return sub.payment === 'card' ? t.card(sub.cardLabel || '····') : t.cash;
};

// Asked for on the website by someone who could not find the link.
export function subscriptionLink(sub: Subscription) {
  const t = {
    es: {
      subject: 'Tu enlace del Pan fijo',
      heading: 'Aquí tienes tu Pan fijo.',
      text: 'Con este botón entras a tu página: salta una semana, ponlo en pausa o date de baja. Para cambiar los panes, el día o la dirección, respóndeme a este email y lo hago yo. Si no lo has pedido tú, no hagas nada.',
    },
    ca: {
      subject: 'El teu enllaç del Pa fix',
      heading: 'Aquí tens el teu Pa fix.',
      text: 'Amb aquest botó entres a la teva pàgina: salta una setmana, posa’l en pausa o dona’t de baixa. Per canviar els pans, el dia o l’adreça, respon-me a aquest correu i ho faig jo. Si no l’has demanat tu, no facis res.',
    },
    en: {
      subject: 'Your weekly bread link',
      heading: 'Here is your weekly bread.',
      text: 'This button opens your page: skip a week, pause it or cancel. To change the breads, the day or the address, reply to this email and I’ll do it. If you didn’t ask for this, do nothing.',
    },
  }[sub.lang];
  const w = copy[sub.lang];
  const url = manageUrl(sub.token, sub.lang);
  return {
    subject: t.subject,
    html: layout(
      sub.lang,
      t.subject,
      intro(w.welcomeKicker, esc(t.heading), esc(t.text)) +
        closing(button(esc(url), w.welcomeButton), ''),
    ),
    text: `${w.hello} ${firstName(sub.name)},\n\n${t.text}\n\n${url}\n\n${brand.name}`,
  };
}

// The owner changed it from the panel at the customer's request.
export function subscriptionChanged(sub: Subscription) {
  const t = copy[sub.lang];
  const url = manageUrl(sub.token, sub.lang);
  const rows = planRows(sub);
  return {
    subject: t.changedSubject,
    html: layout(
      sub.lang,
      t.changedSubject,
      intro(t.welcomeKicker, esc(t.changedHeading), esc(t.changedIntro)) +
        `<tr><td class="pad" style="padding:20px 40px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${details([...rows, [t.paying, esc(payLine(sub))]])}</table></td></tr>` +
        closing(button(esc(url), t.welcomeButton), ''),
    ),
    text: `${t.hello} ${firstName(sub.name)},\n\n${t.changedIntro}\n\n${rows
      .map(([k, v]) => `${k}: ${v.replaceAll('<br>', ' · ')}`)
      .join('\n')}\n${payLine(sub)}\n\n${url}\n\n${brand.name}`,
  };
}

// The saved card was refused: the bread still comes, paid on delivery.
export function chargeFailed(o: Order) {
  const lang = langOf(o);
  const t = copy[lang];
  const url = manageUrl(o.subscription!.token, lang);
  return {
    subject: t.chargeSubject,
    html: layout(
      lang,
      t.chargeSubject,
      intro(
        t.standingKicker,
        esc(t.chargeHeading),
        esc(t.chargeIntro(money(o.total))),
      ) + closing(button(esc(url), t.chargeButton), ''),
    ),
    text: `${t.hello} ${firstName(o.name)},\n\n${t.chargeIntro(money(o.total))}\n\n${url}\n\n${brand.name}`,
  };
}

// Sent when someone joins; `firstDay` is the first delivery if it was placed.
export function subscriptionWelcome(sub: Subscription, firstDay: string) {
  const t = copy[sub.lang];
  const url = manageUrl(sub.token, sub.lang);
  const content =
    intro(
      t.welcomeKicker,
      esc(t.welcomeHeading(firstName(sub.name))),
      esc(t.welcomeIntro(firstDay)),
    ) +
    `<tr><td class="pad" style="padding:20px 40px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${details(planRows(sub))}</table></td></tr>` +
    closing(
      button(esc(url), t.welcomeButton),
      `${esc(t.welcomeHow(standingDayOf(sub)))}<br><br>${esc(payLine(sub))}`,
    );
  const lines = planRows(sub)
    .map(([k, v]) => `${k}: ${v.replaceAll('<br>', ' · ')}`)
    .join('\n');
  return {
    subject: t.welcomeSubject,
    html: layout(sub.lang, t.welcomeSubject, content),
    text: `${t.hello} ${firstName(sub.name)},\n\n${t.welcomeIntro(firstDay)}\n\n${lines}\n\n${t.welcomeHow(standingDayOf(sub))}\n${payLine(sub)}\n${url}\n\n${brand.name}`,
  };
}

// The weekly job could not place the order: no room left in this bake.
export function subscriptionFull(sub: Subscription) {
  const t = copy[sub.lang];
  const url = manageUrl(sub.token, sub.lang);
  const content =
    intro(t.welcomeKicker, esc(t.fullHeading), esc(t.fullIntro)) +
    closing(
      button(esc(url), t.welcomeButton),
      esc(t.welcomeHow(standingDayOf(sub))),
    );
  return {
    subject: t.fullSubject,
    html: layout(sub.lang, t.fullSubject, content),
    text: `${t.hello} ${firstName(sub.name)},\n\n${t.fullIntro}\n\n${url}\n\n${brand.name}`,
  };
}

// A short plain notice for the baker, in Spanish like the other owner emails.
export function ownerNotice(subject: string, rows: [string, string][]) {
  const content = `
<tr><td class="pad" style="padding:40px 40px 8px;">
  <h1 class="h1" style="margin:0;font-family:${display};font-size:32px;line-height:1.1;font-weight:800;color:${c.ink};">${esc(subject)}</h1>
</td></tr>
<tr><td class="pad" style="padding:20px 40px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${details(rows.map(([k, v]) => [esc(k), esc(v)]))}</table>
</td></tr>`;
  return {
    subject,
    html: layout('es', subject, content),
    text: `${subject}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`,
  };
}
