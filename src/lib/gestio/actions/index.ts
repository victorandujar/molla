// Every action of the owner's panel, by the `action` field of its form.
import { setBakeTakingOrders } from '../../store';
import { edit, manual, move, noshow, status } from './orders';
import { pack, routeMove, routeReset } from './route';
import { emails, prepayClear, sub, subEdit, subSkip } from './customers';
import { field, type Action } from './types';

// Stop orders from the web before the usual close, or undo it.
const closeEarly: Action = async (form) => {
  const id = field(form, 'bake');
  const open = form.get('open') === 'yes';
  const ok = !!id && (await setBakeTakingOrders(id, open));
  return {
    ok,
    query: { bake: id, closed: ok ? (open ? 'reopened' : 'closed') : 'none' },
  };
};

export const actions: Record<string, Action> = {
  status,
  noshow,
  move,
  edit,
  manual,
  'close-early': closeEarly,
  'route-move': routeMove,
  'route-reset': routeReset,
  pack,
  sub,
  'sub-edit': subEdit,
  'sub-skip': subSkip,
  'prepay-clear': prepayClear,
  'email-stop': emails(true),
  'email-allow': emails(false),
};
