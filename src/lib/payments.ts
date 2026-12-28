// Card payments through Mollie (cards, Apple Pay, Google Pay, PayPal: what
// the Mollie account has switched on). Bizum and cash are paid on delivery
// and never touch this module.
//
// Mollie's webhook carries only the payment id, never its state: every
// change is read back from Mollie's API with the secret key, so a forged
// call cannot mark an order paid. The return page asks the same way, so an
// order is confirmed even where the webhook cannot reach (local, a
// protected preview).
import { isDemo } from './config';
import type { Lang } from './messages';

const API = 'https://api.mollie.com/v2';
const key = () => (process.env.MOLLIE_API_KEY || '').trim();

// Card payment is offered when a key is set, and always in the local demo,
// which simulates Mollie without calling it.
export const cardEnabled = () => isDemo || /^(live|test)_\w+/.test(key());
export const simulated = () => isDemo && !key();

// How long a card order holds its loaves before it is released unpaid.
// Mollie lets a card payment stay open for about this long.
export const PAYMENT_HOLD_MINUTES = 30;

export type MollieStatus =
  | 'open'
  | 'pending'
  | 'authorized'
  | 'paid'
  | 'canceled'
  | 'expired'
  | 'failed';
export type MolliePayment = {
  id: string;
  status: MollieStatus;
  amount: { value: string; currency: string };
  amountRefunded?: { value: string; currency: string };
  metadata?: { orderId?: string; subscriptionId?: string } | null;
  customerId?: string;
  mandateId?: string;
  paidAt?: string;
  _links?: { checkout?: { href: string } };
};

export class PaymentError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

async function mollie<T>(
  path: string,
  init: { method?: string; body?: unknown; idempotencyKey?: string } = {},
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${key()}`,
      'Content-Type': 'application/json',
      ...(init.idempotencyKey
        ? { 'Idempotency-Key': init.idempotencyKey }
        : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = (await response.json().catch(() => ({}))) as T & {
    detail?: string;
  };
  if (!response.ok)
    // Mollie's detail names the field, never the card or the customer.
    throw new PaymentError(
      `Mollie ${response.status}: ${data.detail || response.statusText}`,
      response.status,
    );
  return data;
}

// "12.50": Mollie wants the amount as a string with two decimals.
export const mollieAmount = (cents: number) => ({
  currency: 'EUR',
  value: (cents / 100).toFixed(2),
});
const locales: Record<Lang, string> = {
  ca: 'ca_ES',
  es: 'es_ES',
  en: 'en_GB',
};

export async function createPayment(input: {
  orderId: string;
  code: string;
  totalCents: number;
  lang: Lang;
  redirectUrl: string;
  webhookUrl?: string;
}): Promise<{ id: string; checkoutUrl: string }> {
  const payment = await mollie<MolliePayment>('/payments', {
    method: 'POST',
    body: {
      amount: mollieAmount(input.totalCents),
      description: `Molla ${input.code}`,
      redirectUrl: input.redirectUrl,
      // Mollie refuses a webhook it cannot reach (localhost): left out there,
      // the return page confirms the order instead.
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      locale: locales[input.lang],
      metadata: { orderId: input.orderId },
    },
  });
  const checkoutUrl = payment._links?.checkout?.href;
  if (!checkoutUrl) throw new PaymentError('Mollie: no checkout link');
  return { id: payment.id, checkoutUrl };
}

export const getPayment = (id: string) =>
  mollie<MolliePayment>(`/payments/${encodeURIComponent(id)}`);

export async function refundPayment(id: string, totalCents: number) {
  await mollie(`/payments/${encodeURIComponent(id)}/refunds`, {
    method: 'POST',
    body: { amount: mollieAmount(totalCents), description: 'Molla' },
  });
}

// ---- Pa fix: a saved card ---------------------------------------------------
// The customer authorises the card once, with a 0 € "first" payment on
// Mollie's page; Mollie keeps it as a mandate, and each delivery is charged
// to it. No card data ever reaches this site.
export const createCustomer = async (name: string, email: string) =>
  (
    await mollie<{ id: string }>('/customers', {
      method: 'POST',
      body: { name, email },
    })
  ).id;

export async function createSetupPayment(input: {
  subscriptionId: string;
  customerId: string;
  lang: Lang;
  redirectUrl: string;
  webhookUrl?: string;
}): Promise<{ id: string; checkoutUrl: string }> {
  const description = {
    ca: 'Molla · Pa fix: autorització de la targeta',
    es: 'Molla · Pan fijo: autorización de la tarjeta',
    en: 'Molla · Weekly bread: card authorisation',
  }[input.lang];
  const payment = await mollie<MolliePayment>('/payments', {
    method: 'POST',
    body: {
      amount: mollieAmount(0),
      description,
      sequenceType: 'first',
      method: 'creditcard',
      customerId: input.customerId,
      redirectUrl: input.redirectUrl,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      locale: locales[input.lang],
      metadata: { subscriptionId: input.subscriptionId },
    },
  });
  const checkoutUrl = payment._links?.checkout?.href;
  if (!checkoutUrl) throw new PaymentError('Mollie: no checkout link');
  return { id: payment.id, checkoutUrl };
}

export type Mandate = {
  id: string;
  status: 'valid' | 'pending' | 'invalid';
  details?: { cardLabel?: string | null; cardNumber?: string } | null;
};
const customerPath = (id: string) => `/customers/${encodeURIComponent(id)}`;
export const getMandate = (customerId: string, mandateId: string) =>
  mollie<Mandate>(
    `${customerPath(customerId)}/mandates/${encodeURIComponent(mandateId)}`,
  );
// "Visa ···· 4242": all this site keeps of the card.
export const cardLabelOf = (m: Mandate) =>
  `${m.details?.cardLabel || 'Tarjeta'} ···· ${(m.details?.cardNumber || '').slice(-4)}`.trim();
export async function revokeMandate(customerId: string, mandateId: string) {
  try {
    await mollie(
      `${customerPath(customerId)}/mandates/${encodeURIComponent(mandateId)}`,
      { method: 'DELETE' },
    );
  } catch (e) {
    // Already gone at Mollie.
    if (e instanceof PaymentError && [404, 410].includes(e.status)) return;
    throw e;
  }
}
export const chargeMandate = (input: {
  orderId: string;
  code: string;
  totalCents: number;
  customerId: string;
  mandateId: string;
  webhookUrl?: string;
}) =>
  mollie<MolliePayment>('/payments', {
    method: 'POST',
    idempotencyKey: `molla-charge-${input.orderId}`,
    body: {
      amount: mollieAmount(input.totalCents),
      description: `Molla ${input.code}`,
      sequenceType: 'recurring',
      customerId: input.customerId,
      mandateId: input.mandateId,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      metadata: { orderId: input.orderId },
    },
  });
// A charge of this order already at Mollie, after a try without an answer.
export async function findCharge(customerId: string, orderId: string) {
  const list = await mollie<{ _embedded?: { payments?: MolliePayment[] } }>(
    `${customerPath(customerId)}/payments?limit=50`,
  );
  return (
    list._embedded?.payments?.find((p) => p.metadata?.orderId === orderId) ??
    null
  );
}

// Mollie ids look like tr_WDqYK6vllg: anything else is not worth a call.
export const isPaymentId = (id: string) => /^tr_[A-Za-z0-9]{4,40}$/.test(id);

// What a Mollie state means for the order.
export const outcome = (status: MollieStatus) =>
  status === 'paid'
    ? 'paid'
    : status === 'canceled' || status === 'expired' || status === 'failed'
      ? 'failed'
      : 'open';
