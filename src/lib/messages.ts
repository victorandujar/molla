// Messages the server sends back to the page, in the visitor's language.
import { BARCELONA_MINIMUM, euros } from './delivery';
export const LANGS = ['ca', 'es', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (v: unknown): v is Lang =>
  typeof v === 'string' && (LANGS as readonly string[]).includes(v);
// Stored or requested languages fall back to Spanish when unknown.
export const toLang = (v: unknown, fallback: Lang = 'es'): Lang =>
  isLang(v) ? v : fallback;
// Locale for Intl date and number formats.
export const locales = { ca: 'ca-ES', es: 'es-ES', en: 'en-GB' } as const;
export const localeOf = (lang: Lang) => locales[lang];
// Each language named in itself, and the link that offers it.
export const langNames = { ca: 'Català', es: 'Castellano', en: 'English' };
export const langSwitchAria = {
  ca: 'Llegeix aquesta pàgina en català',
  es: 'Lee esta página en castellano',
  en: 'Read this page in English',
};
export const messages = {
  es: {
    closed: 'Todavía no hemos abierto las reservas. Vuelve pronto.',
    origin: 'Solicitud no válida.',
    tooLarge: 'Solicitud demasiado larga.',
    rateLimited:
      'Has enviado varias solicitudes. Espera diez minutos y vuelve a intentarlo.',
    invalid: 'Revisa los datos.',
    name: 'Escribe tu nombre.',
    email: 'Revisa tu email.',
    phone: 'Revisa tu teléfono.',
    pickup: 'Confirma la entrega o la recogida del pedido.',
    terms: 'Acepta las condiciones del pan fijo para continuar.',
    delivery: 'Elige si lo recoges en Sant Boi o te lo llevo a casa.',
    town: 'Elige tu municipio para la entrega a domicilio.',
    address: 'Escribe la dirección de entrega: calle, número y piso.',
    slot: 'La franja de tarde solo existe los miércoles. Elige mediodía.',
    barcelonaDay:
      'A Barcelona solo reparto los sábados. Elige el sábado o la recogida en Sant Boi.',
    barcelonaMinimum:
      `A Barcelona reparto a partir de ${euros(BARCELONA_MINIMUM, 'es')} de pedido. Añade algo más o elige la recogida en Sant Boi.`,
    notes: 'Las instrucciones de entrega no pueden pasar de 200 caracteres.',
    privacy: 'Necesitamos tu aceptación para gestionar el pedido.',
    capacity:
      'Esta hornada ya no admite esa cantidad. Puedes apuntarte a la próxima.',
    bakeChanged: 'La hornada ha cambiado. Recarga la página.',
    discount:
      'El descuento tiene que ser una cantidad en euros (por ejemplo 2 o 1,50) y no puede pasar del total del pedido.',
    empty:
      'Añade al menos una hogaza, un banana bread o una pieza de bollería.',
    bananaCapacity:
      'Ya no queda tanto banana bread en esta hornada. Prueba con menos.',
    pastryCapacity:
      'Ya no quedan tantas piezas de bollería en esta hornada. Prueba con menos.',
    productUnavailable: 'Este pan no está disponible.',
    priceChanged: 'Este pan ha cambiado de precio. Contacta antes de reservar.',
    reservationFailed:
      'No se ha podido procesar la reserva. Conservamos tus datos en el formulario; vuelve a intentarlo.',
    waitlistInvalid: 'Revisa el email y acepta recibir el aviso.',
    waitlistFailed: 'No se ha podido guardar tu aviso. Inténtalo de nuevo.',
    prepayRequired:
      'Como la última vez no se pudo entregar el pedido, esta vez se paga con tarjeta al reservar. Elige «Con tarjeta».',
    cardUnavailable:
      'Ahora mismo no se puede pagar con tarjeta. Elige Bizum o efectivo al recibirlo.',
    paymentFailed:
      'No hemos podido abrir el pago con tarjeta. No se ha cobrado nada; vuelve a intentarlo o elige pagar al recibirlo.',
    unavailable: 'No podemos consultar la disponibilidad.',
  },
  ca: {
    closed: 'Encara no hem obert les reserves. Torna aviat.',
    origin: 'Sol·licitud no vàlida.',
    tooLarge: 'Sol·licitud massa llarga.',
    rateLimited:
      'Has enviat diverses sol·licituds. Espera deu minuts i torna-ho a provar.',
    invalid: 'Revisa les dades.',
    name: 'Escriu el teu nom.',
    email: 'Revisa el correu electrònic.',
    phone: 'Revisa el telèfon.',
    pickup: 'Confirma el lliurament o la recollida de la comanda.',
    terms: 'Accepta les condicions del pa fix per continuar.',
    delivery: 'Tria si el recolliràs a Sant Boi o vols que te’l porti a casa.',
    town: 'Tria el teu municipi per a l’entrega a domicili.',
    address: 'Escriu l’adreça d’entrega: carrer, número i pis.',
    slot: 'La franja de tarda només existeix els dimecres. Tria migdia.',
    barcelonaDay:
      'A Barcelona només reparteixo els dissabtes. Tria el dissabte o la recollida a Sant Boi.',
    barcelonaMinimum:
      `A Barcelona reparteixo a partir de ${euros(BARCELONA_MINIMUM, 'ca')} de comanda. Afegeix-hi alguna cosa més o tria la recollida a Sant Boi.`,
    notes: 'Les instruccions d’entrega no poden passar de 200 caràcters.',
    privacy: 'Necessitem la teva acceptació per gestionar la comanda.',
    capacity:
      'Aquesta fornada ja no admet aquesta quantitat. Pots apuntar-te a la propera.',
    bakeChanged: 'La fornada ha canviat. Recarrega la pàgina.',
    discount:
      'El descompte ha de ser una quantitat en euros (per exemple 2 o 1,50) i no pot passar del total de la comanda.',
    empty:
      'Afegeix com a mínim un pa, un banana bread o una peça de brioixeria.',
    bananaCapacity:
      'Ja no queda tant banana bread en aquesta fornada. Prova-ho amb menys.',
    pastryCapacity:
      'Ja no queden tantes peces de brioixeria en aquesta fornada. Prova-ho amb menys.',
    productUnavailable: 'Aquest pa no està disponible.',
    priceChanged: 'Aquest pa ha canviat de preu. Contacta abans de reservar.',
    reservationFailed:
      'No s’ha pogut processar la reserva. Conservem les teves dades al formulari; torna-ho a provar.',
    waitlistInvalid: 'Revisa el correu i accepta rebre l’avís.',
    waitlistFailed: 'No s’ha pogut desar el teu avís. Torna-ho a provar.',
    prepayRequired:
      'Com que l’última vegada no es va poder entregar la comanda, aquest cop es paga amb targeta en reservar. Tria «Amb targeta».',
    cardUnavailable:
      'Ara mateix no es pot pagar amb targeta. Tria Bizum o efectiu en rebre-la.',
    paymentFailed:
      'No hem pogut obrir el pagament amb targeta. No s’ha cobrat res; torna-ho a provar o tria pagar en rebre-la.',
    unavailable: 'No podem consultar la disponibilitat.',
  },
  en: {
    closed: 'Orders are not open yet. Come back soon.',
    origin: 'Invalid request.',
    tooLarge: 'Request too long.',
    rateLimited:
      'You have sent several requests. Wait ten minutes and try again.',
    invalid: 'Please check your details.',
    name: 'Please write your name.',
    email: 'Please check your email.',
    phone: 'Please check your phone number.',
    pickup: 'Please confirm the delivery or pickup of your order.',
    terms: 'Accept the standing order terms to continue.',
    delivery: 'Choose pickup in Sant Boi or home delivery.',
    town: 'Choose your town for home delivery.',
    address: 'Write the delivery address: street, number and flat.',
    slot: 'The evening slot is only on Wednesdays. Choose midday.',
    barcelonaDay:
      'I only deliver to Barcelona on Saturdays. Choose Saturday or pickup in Sant Boi.',
    barcelonaMinimum:
      `Barcelona deliveries start at a ${euros(BARCELONA_MINIMUM, 'en')} order. Add something else or choose pickup in Sant Boi.`,
    notes: 'Delivery instructions cannot be longer than 200 characters.',
    privacy: 'We need your consent to handle the order.',
    capacity:
      'This bake can no longer take that quantity. You can sign up for the next one.',
    bakeChanged: 'The bake has changed. Reload the page.',
    discount:
      'The discount must be an amount in euros (for example 2 or 1.50) and cannot exceed the order total.',
    empty: 'Add at least one loaf, a banana bread or a pastry.',
    bananaCapacity:
      'There is not that much banana bread left in this bake. Try fewer.',
    pastryCapacity:
      'There are not that many pastries left in this bake. Try fewer.',
    productUnavailable: 'This bread is not available.',
    priceChanged:
      'The price of this bread has changed. Get in touch before ordering.',
    reservationFailed:
      'We could not process the order. Your details are still in the form; please try again.',
    waitlistInvalid: 'Check the email and agree to receive the notice.',
    waitlistFailed: 'We could not save your notice. Please try again.',
    prepayRequired:
      'As your last order could not be handed over, this time it is paid by card when ordering. Choose «By card».',
    cardUnavailable:
      'Card payment is not available right now. Choose Bizum or cash on delivery.',
    paymentFailed:
      'We could not open the card payment. Nothing was charged; try again or choose to pay on delivery.',
    unavailable: 'We cannot check availability.',
  },
} satisfies Record<Lang, Record<string, string>>;
export type MessageKey = keyof typeof messages.es;
export const isMessageKey = (key: string): key is MessageKey =>
  Object.hasOwn(messages.es, key);
// Expected failures carry a message key; the route translates it.
export class AppError extends Error {
  constructor(
    public key: MessageKey,
    public status = 409,
  ) {
    super(key);
  }
}
