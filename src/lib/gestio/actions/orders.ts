// Actions on one order: delivered or back, cancelled, not collected, edited,
// moved to another bake, and noting a new one by hand.
import { randomUUID } from 'node:crypto';
import {
  currentBake,
  editOrder,
  listBakes,
  moveOrder,
  requirePrepay,
  reserve,
  setOrderStatus,
} from '../../store';
import {
  lateBakeOpen,
  ownerCanNote,
  paidOnline,
  reservationSchema,
} from '../../domain';
import { AppError } from '../../messages';
import { after, issue } from '../../http';
import { refundIfPaid } from '../../checkout';
import { sendCancelledByOwner } from '../../email';
import { field, fields, type Action } from './types';
import { breadFields } from '../bread-lines';

const log = (what: string, e: unknown) =>
  console.error(what, e instanceof Error ? e.message : e);
const failure = (e: unknown, what: string) => {
  if (e instanceof AppError) return e.key;
  log(what, e);
  return 'reservationFailed';
};

// Delivered (or collected), undone, or cancelled with an apology email and,
// when paid by card, Mollie's refund.
export const status: Action = async (form) => {
  const to = field(form, 'to');
  const bake = field(form, 'bake');
  let ok = false;
  if (to === 'COLLECTED' || to === 'CANCELLED' || to === 'CONFIRMED') {
    const changed = await setOrderStatus(field(form, 'id'), to);
    ok = !!changed;
    // `quiet`: a duplicate or an order noted by mistake, not paid by card:
    // it goes without telling the customer.
    if (changed && to === 'CANCELLED' && field(form, 'quiet') === '1') {
      if (paidOnline(changed)) after(refundIfPaid(changed));
    } else if (changed && to === 'CANCELLED')
      after(
        Promise.all([sendCancelledByOwner(changed), refundIfPaid(changed)]),
      );
  }
  return {
    ok,
    query: { bake, done: ok ? to : 'none' },
    hash: field(form, 'back') || 'pedidos',
  };
};

// Not collected and not warned: that phone pays by card from now on.
export const noshow: Action = async (form) => {
  const phone = field(form, 'phone');
  const ok = phone.replace(/\D/g, '').length >= 9;
  if (ok) await requirePrepay(phone, field(form, 'code'));
  return {
    ok,
    query: { bake: field(form, 'bake'), done: ok ? 'NOSHOW' : 'none' },
    hash: field(form, 'back') || 'pedidos',
  };
};

// An order noted in the wrong bake goes to the one it belongs to.
export const move: Action = async (form) => {
  const to = field(form, 'to');
  const ok = !!to && !!(await moveOrder(field(form, 'id'), to));
  return {
    ok,
    query: { bake: field(form, 'bake'), done: ok ? 'MOVED' : 'none' },
    hash: 'pedidos',
  };
};

// A change at the last minute: the order keeps its code and its place.
export const edit: Action = async (form) => {
  const id = field(form, 'id');
  const bake = field(form, 'bake');
  let why = '';
  try {
    const parsed = reservationSchema.safeParse({
      ...fields(form),
      ...breadFields(form),
      requestId: randomUUID(),
      bakeId: bake || 'edit',
      privacy: 'yes',
      lang: 'es',
      // The owner's own order: only the bake's limits, not a customer's.
      ownerOrder: 'yes',
    });
    if (!parsed.success) why = issue(parsed.error, 'invalid');
    else if (!(await editOrder(id, parsed.data))) why = 'gone';
  } catch (e) {
    why = failure(e, 'Order edit failed');
  }
  return {
    ok: !why,
    query: { bake, edited: why || 'ok', ...(why ? { order: id } : {}) },
    hash: why ? `pedido-${id}` : 'pedidos',
  };
};

// An order taken by Instagram, WhatsApp or in person, so the bake counts
// every loaf. No emails: the customer already talked to the baker. It goes
// to the bake the owner picks (any not yet baked), or else the open one.
export const manual: Action = async (form) => {
  let why = '';
  let bakeId = '';
  let created = '';
  try {
    const active = await currentBake();
    const chosen = field(form, 'bake') || active.id;
    bakeId = chosen;
    const late =
      chosen !== active.id &&
      (await listBakes()).some(
        (b) => b.id === chosen && (lateBakeOpen(b) || ownerCanNote(b)),
      );
    if (chosen !== active.id && !late) throw new AppError('bakeChanged');
    const parsed = reservationSchema.safeParse({
      ...fields(form),
      ...breadFields(form),
      requestId: randomUUID(),
      bakeId,
      privacy: 'yes',
      lang: 'es',
      // The owner's own order: only the bake's limits, not a customer's.
      ownerOrder: 'yes',
    });
    if (!parsed.success) why = issue(parsed.error, 'invalid');
    else
      created = (
        await reserve({ ...parsed.data, lang: 'es' }, undefined, {
          late,
          owner: true,
        })
      ).id;
  } catch (e) {
    why = failure(e, 'Manual order failed');
  }
  return {
    ok: !why,
    query: {
      bake: bakeId,
      manual: why || 'ok',
      ...(created ? { pedido: created } : {}),
    },
    hash: 'manual',
  };
};
