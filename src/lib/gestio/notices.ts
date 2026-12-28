// What the panel says after an action: each action redirects with a short
// code in the query, read back here into a sentence for the section it
// belongs to.
import { isMessageKey, messages } from '../messages';
import { statusLabels } from './format';
import type { Order } from '../domain';

// The sentence for a code, or nothing for an unknown one.
const pick = (map: Record<string, string>, key: string | null) =>
  map[key || ''] ?? '';
const why = (key: string, fallback: string) =>
  isMessageKey(key) ? messages.es[key] : fallback;

function ordersNotice(done: string | null) {
  if (!done) return '';
  return (
    pick(
      {
        none: 'Ese pedido ya había cambiado de estado. Revisa la lista.',
        MOVED: 'Pedido movido de hornada. Ya no ocupa sitio en esta.',
        NOSHOW:
          'Apuntado: a partir de ahora ese teléfono solo podrá pedir pagando con tarjeta.',
        PREPAY_CLEARED: 'Quitado de la lista: vuelve a poder pagar al recibir.',
        CANCELLED: 'Pedido cancelado. El cliente recibirá un email avisándole.',
        ROUTE: 'Orden de la ruta guardado.',
        ROUTE_RESET: 'Ruta ordenada otra vez por pueblos.',
        PACKED: 'Bolsa marcada como lista.',
        UNPACKED: 'Bolsa marcada como pendiente.',
      },
      done,
    ) ||
    `Pedido marcado como ${statusLabels[done as Order['status']]?.toLowerCase() || 'actualizado'}.`
  );
}

export function notices(q: URLSearchParams) {
  const closed = q.get('closed');
  const edited = q.get('edited');
  const manual = q.get('manual');
  const sub = q.get('subdone');
  const mail = q.get('mail');
  const who = q.get('who') || '';
  return {
    orders: ordersNotice(q.get('done')),
    close: pick(
      {
        closed:
          'Hornada cerrada. La web ya no acepta pedidos para esta hornada; la siguiente se abre a la hora de siempre.',
        reopened:
          'Hornada abierta otra vez. La web vuelve a aceptar pedidos hasta el cierre.',
        none: 'No ha cambiado nada: la hornada ya no estaba abierta (o ya había pasado su cierre).',
      },
      closed,
    ),
    edit: !edited
      ? ''
      : edited === 'ok'
        ? 'Pedido modificado. La hornada, los totales y la hoja de amasado ya lo cuentan.'
        : edited === 'gone'
          ? 'Ese pedido ya no existe o está cancelado. Revisa la lista.'
          : `No se ha podido modificar: ${why(edited, 'revisa los datos.')}`,
    editedOrder: edited && edited !== 'ok' ? q.get('order') : null,
    manual: !manual
      ? ''
      : manual === 'ok'
        ? 'Pedido apuntado. Ya cuenta en la hornada y en la lista de pedidos.'
        : `No se ha podido apuntar: ${why(manual, 'revisa los datos.')}`,
    manualFailed: !!manual && manual !== 'ok',
    // The order just noted by hand, to show its message ready to copy.
    noted: manual === 'ok' ? q.get('pedido') : null,
    sub: !sub
      ? ''
      : pick(
          {
            SKIPPED: 'Hecho: se salta la próxima entrega.',
            UNSKIPPED: 'Hecho: ya no se salta la próxima entrega.',
            EDITED: 'Pan fijo modificado. Se aplica desde su próximo pedido.',
            EDITED_OPEN:
              'Pan fijo modificado, y también su pedido de esta semana.',
            EDITED_PLACED:
              'Pan fijo modificado. Ya tiene pedido en la hornada abierta de su nuevo día.',
            EDITED_CANCELLED:
              'Pan fijo modificado. Su pedido abierto era del día anterior y se ha cancelado; empieza en la próxima hornada de su nuevo día.',
            EDITED_NEXT:
              'Pan fijo modificado, pero en la hornada abierta no hay sitio para el cambio: su pedido de esta semana sigue como estaba y el cambio empieza en el siguiente.',
            none: 'Ese pan fijo ya había cambiado. Revisa la lista.',
            PAUSED:
              'Pan fijo pausado. Su pedido abierto de esta semana se ha cancelado.',
            ACTIVE: 'Pan fijo reanudado.',
            CANCELLED:
              'Pan fijo dado de baja. Su pedido abierto de esta semana se ha cancelado.',
          },
          sub,
        ) || `No se ha podido modificar: ${why(sub, 'revisa los datos.')}`,
    editedSub: q.get('subid'),
    mail:
      mail === 'stopped'
        ? `${who} dado de baja: sale de la lista de avisos y no recibirá más emails automáticos.`
        : mail === 'allowed'
          ? `${who} vuelve a poder recibir emails. No se ha apuntado a la lista: si la quiere, que se apunte en la web.`
          : mail === 'bad'
            ? 'No se ha podido: revisa que el email esté bien escrito.'
            : '',
  };
}
export type Notices = ReturnType<typeof notices>;
