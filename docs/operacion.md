# Operación semanal

## Entornos y bases de datos

Hay dos bases en el mismo proyecto de Neon, cada una con su usuario:

- `neondb` (producción): solo la usan `www.mollapa.com` y los scripts `:prod`, con credenciales en `.env.production`.
- `molla_dev` (desarrollo y Preview): la usan `.env` y las Preview de Vercel. Su usuario `molla_dev` no puede conectarse a `neondb`.

Los scripts sin sufijo (`npm run bake`, `npm run orders`, `npm run db:migrate`) trabajan contra `molla_dev`. Para producción: `npm run bake:prod`, `npm run orders:prod`, `npm run db:migrate:prod` y `npm run db:seed:prod`. Todos muestran host y base antes de empezar, y los que escriben exigen `--yes`.

Las Preview tienen `LIVE_ORDERS=true` contra `molla_dev` y sin `RESEND_API_KEY`: se puede reservar y probar la gestión sin tocar clientes reales ni enviar emails.

## Gestión desde el móvil: /gestio

`https://www.mollapa.com/gestio`, con la contraseña `ADMIN_PASSWORD` (en `.env.production`; en Vercel, Production). Muestra la hornada activa (o cualquiera de las 12 últimas): reservadas, por recoger, importe por cobrar y cada pedido con código, teléfono, WhatsApp, email y, si es a domicilio, municipio y dirección (enlazada a Google Maps para preparar la ruta). Botones:

- **Marcar recogido** (con **Deshacer** por si te equivocas).
- **Cancelar…**: pide confirmación, libera las hogazas y no se puede deshacer.
- **Cerrar la hornada ya** (arriba, junto a la fecha): deja de aceptar pedidos de la web antes de las 20:00, por ejemplo cuando ya tienes bastantes panes. La web la muestra agotada hasta su cierre de siempre, y entonces se abre la siguiente como cada semana. Tú puedes seguir apuntando y editando pedidos en el panel (dentro del cupo). **Volver a abrirla** lo deshace mientras no haya llegado la hora de cierre.
- **Editar pedido…**: el mismo formulario del pedido manual, ya rellenado. Cambia piezas, entrega o contacto y guarda: el pedido conserva su código y su hornada, y el cupo, «Por cobrar», «Hogazas por recoger» y la hoja de amasado lo cuentan al momento (también después del cierre, antes de hornear). Quitar siempre se puede; añadir respeta el cupo de la hornada. Las piezas que ya tenía mantienen su precio. No avisa al cliente.

«Apuntar un pedido» (`#manual`) registra los pedidos que llegan por Instagram, WhatsApp o en persona: elige el canal, las piezas, la entrega y el contacto del cliente. Va a la hornada abierta, ocupa su cupo y aparece en la lista con su canal, pero no envía emails ni suma al embudo de la web (que solo mide lo que pasa en la página).

«Emails» (`#emails`) enseña quién ha recibido cada tipo de email en los últimos 28 días (confirmación, recordatorio, «hornada abierta», «último aviso», campañas, «¿qué tal el pan?», oferta del pan fijo y regalo por invitar), la lista de avisos y los dados de baja. **Dar de baja** (escribiendo el email, o desde la lista) saca a esa persona de la lista y la excluye de todos los emails automáticos; solo le siguen llegando la confirmación y el recordatorio de un pedido que haga ella misma. Si luego se vuelve a apuntar por su cuenta (confirma la lista o marca la casilla al reservar), la baja se levanta. **Volver a permitir** deshace una baja hecha por error, sin volver a apuntarla a la lista. Migración `018_email_optouts.sql`.

Debajo, el embudo de los últimos 28 días y los avisos confirmados o pendientes. La sesión dura 12 horas, la cookie solo viaja a `/gestio` y hay 5 intentos de contraseña cada 10 minutos por IP. Cambiar `ADMIN_PASSWORD` (y redesplegar) cierra todas las sesiones.

## Hornadas: ciclo semanal automático

`src/lib/config.ts` contiene marca, producto, receta y precio en céntimos. La hornada que se muestra y admite pedidos se lee de la base de datos: la próxima recogida no completada o, si no hay ninguna, la última (que aparecerá como cerrada con la lista de avisos).

El ciclo semanal no requiere intervención. Hay dos hornadas por semana y siempre una abierta: la del **miércoles** se reserva del jueves a las 20:00 al lunes a las 20:00, y la del **sábado** del lunes a las 20:00 al jueves a las 20:00 (hora de Madrid). Al cerrar una se abre la otra, para que nunca haya días sin poder reservar. Pan, banana bread y bollería (croissants y xocomollas por unidad) se entregan los dos días, cada hornada con su propio cupo; las combinaciones también se pueden pedir en las dos. Cada pan fijo es de un día, miércoles o sábado (lo elige el cliente al apuntarse; migración `010_standing_day.sql`), y solo genera pedidos en la hornada de ese día. Las hornadas especiales de otros días, como los jueves de Navidad, no generan pan fijo. Los días y cierres se cambian en `bakeDays` (`src/lib/domain.ts`). Mientras tanto, `/gestio` sigue mostrando por defecto la hornada pendiente de hornear y entregar. La hornada nueva conserva el cupo, la hora y la franja de recogida de la anterior, pero empieza con 0 reservas. Los pedidos anteriores no se borran: quedan en su hornada para el histórico y la gestión. La tarea diaria vuelve a reconciliar el ciclo, así que recupera automáticamente una ejecución de cron perdida. Además, cada visita a la web comprueba que la hornada que enseña es la que toca y está aceptando pedidos; si no (cron perdido, una hornada que quedó cerrada o con un cierre mal puesto), la reconcilia en ese momento: la hornada que toca se abre con su cierre del calendario (salvo si está agotada) y, si no existe, se crea con el siguiente número libre. Por eso no conviene cerrar a mano la hornada en curso con `npm run bake -- status ... CLOSED`: se volvería a abrir sola. Para cerrarla antes de hora usa el botón «Cerrar la hornada ya» de `/gestio`.

Todos los comandos muestran el host de la base de datos. Los que escriben exigen `--yes`: revisa antes el host, porque `.env` apunta a producción.

- `npm run bake`: lista hornadas con estado, reservas/capacidad, apertura, cierre y recogida.
- `npm run bake:prod -- new 2026-10-03 --capacity=10 --yes`: crea manualmente una hornada excepcional (`hornada-002`, …). Por defecto la recogida es a las 12:00, cierra dos días antes a las 20:00, abre en el momento de crearla y usa la franja de `PICKUP_WINDOW`. Ajustable con `--pickup-time=HH:MM`, `--deadline=AAAA-MM-DDTHH:MM`, `--opens=AAAA-MM-DDTHH:MM` y `--window="de 11:00 a 13:00"`, siempre en hora de Madrid (el cambio de horario se calcula solo). La web muestra el cierre, el día y la franja de cada hornada; no hay fechas escritas a mano en los textos.
- `npm run bake:prod -- window hornada-002 "de 11:00 a 13:00" --yes`: cambia la franja. Los pedidos ya confirmados conservan la franja con la que se confirmaron.
- `npm run bake -- capacity hornada-002 8 --yes`: cambia el cupo; nunca por debajo de lo ya reservado.
- `npm run bake -- status hornada-001 COMPLETED --yes`: marca la hornada como entregada tras la recogida. Estados: UPCOMING, OPEN, SOLD_OUT, CLOSED y COMPLETED.

El cierre se aplica en el servidor a la hora exacta. Las reservas bloquean la fila de la hornada (`FOR UPDATE`): probado el 14/09/2026 contra Neon con cinco reservas simultáneas por las tres últimas hogazas (entraron tres, sin sobreventa). Los pedidos cancelados liberan unidades. El precio del producto debe coincidir entre configuración y base de datos; si no, se rechaza la reserva.

Hornada actual: `hornada-001`, recogida el sábado 26/09/2026, cierre el jueves 24/09 a las 20:00, 10 hogazas, máximo 4 por pedido.

La web no enseña cuántos quedan: ni de pan, ni de banana bread, ni de bollería. Cada producto sale disponible sin cifras, con «Quedan pocas/pocos» cuando queda la última quinta parte del tope (2 hogazas de 10, 1 mitad de banana bread, 10 piezas de bollería) y «Agotado» a cero. Los topes siguen en el servidor y las cifras las ves en `/gestio`. `/api/bake` solo devuelve el nivel y el máximo que admite un pedido.

## Consultar y preparar

Los comandos siguientes aparecen sin sufijo; para producción usa `orders:prod`.

- `npm run orders -- summary`: resumen sin mostrar datos personales, por hornada y canal; clientes distintos, repetición, importe medio y avisos.
- `npm run orders -- export .data/pedidos.csv`: lista privada con nombre, contacto, producto, cantidad, importe (céntimos), estado y estado del email.
- `npm run orders -- funnel --days=28`: embudo por evento y canal (visitas, ven la hornada, empiezan a reservar, reservan, se apuntan al aviso).
- `npm run orders -- collected 001-K7QM --yes`: marca una reserva confirmada como recogida. Acepta el código de recogida (número de hornada + 4 caracteres sin 0/O, 1/I/L) o la referencia UUID interna.
- `npm run orders -- cancel 001-K7QM --yes`: cancela una reserva confirmada. No se puede reactivar una cancelada mediante este comando; se crea una nueva reserva para validar cupo.
- `npm run orders -- waitlist .data/avisos.json`: exporta solo los avisos **confirmados** (doble opt-in), con su idioma. Los avisos semanales ya se envían solos (ver «Embudo automático»); la exportación queda para copias o envíos especiales, con un enlace a `https://DOMINIO/baja?token=TOKEN&lang=IDIOMA` por destinatario.
- `npm run orders -- purge --months=12 --yes`: anonimiza nombre, email, teléfono y dirección de entrega de los pedidos cuya recogida tiene más de N meses. Conserva importes, cantidades, fechas, canal y municipio de entrega para las métricas. Ajusta N al plazo de conservación publicado.

Las exportaciones se crean con permisos privados. No subirlas a Git. En local sin DATABASE_URL, los comandos de lectura usan `.data/demo.json`. No trasladar datos ficticios a producción. La lista y el resumen son herramientas de operación; no hay un panel público con pedidos.

## Tareas automáticas: ciclo, recordatorios y reintentos

Vercel Cron llama cada día a `/api/cron/cycle` a las 19:05 UTC (20:05 en invierno y 21:05 en verano en Madrid), justo después de los cierres del lunes y del jueves (y la web abre la hornada que toca al momento si el cron aún no ha pasado). El cierre público se aplica exactamente a las 20:00 del jueves mediante la fecha límite de la hornada; el cron persiste después el estado `CLOSED`, abre la hornada siguiente y coloca los pedidos de pan fijo. Las invocaciones redundantes son seguras: una transacción bloqueada evita crear dos hornadas. Además llama cada día a `/api/cron/daily` a las 16:00 UTC (18:00 en verano y 17:00 en invierno), autenticado con `CRON_SECRET`. La tarea diaria reconcilia también el ciclo como respaldo y después:

1. Envía un **recordatorio** en el idioma del cliente a los pedidos confirmados cuya recogida cae en las próximas 30 horas: con recogida el sábado a mediodía, llega el viernes por la tarde. Cada pedido se marca antes de enviar, para que dos ejecuciones no dupliquen el email. Si el envío falla, se desmarca.
2. **Reintenta** las confirmaciones en FAILED o PENDING de más de 10 minutos, para recogidas futuras. Usa la misma clave idempotente, así que Resend no duplica un email que ya había aceptado.
3. Borra los límites de peticiones antiguos y los avisos sin confirmar de más de 7 días.

El resultado (`reminders`, `reminderFailures`, `retried`) aparece en los logs de la ejecución en Vercel (Settings → Cron Jobs). En `/gestio` cada pedido indica si el recordatorio salió.

## Hoja de amasado (email la noche del cierre)

La noche en que cierra cada hornada (lunes y jueves a las 20:00; martes en las semanas de Navidad) llega a `AMASADO_EMAIL` (o, si no está, a `CONTACT_EMAIL`) un email con lo que hay que amasar al día siguiente, en este orden: resumen (panes por tipo, fechas de amasado y horneado), esta noche (poolish por bote, poolish de leche, levain), mañana una masa por bloque (blanca, integral, leche, masa madre) con su masa total, reparto de la masa por sabor para dividirla en el tercer pliegue (masa 1.013 g + relleno = pieza), mise en place de toppings, despensa en dos columnas (hoy y mañana), comprobación por masa, hornadas (hogazas ÷ 6 en el Rofco B20; leche y bollería en el RMG a 170 °C) y avisos. Si alguna masa no cuadra, el email avisa y no lleva cifras. Sale hacia las 20:30, siempre después del cierre y solo con los pedidos no cancelados de esa hornada. La misma hoja se ve en `/gestio` → «Hoja de amasado de esta hornada», con un botón para enviártela en ese momento.

- **Recetas**: `src/lib/recipes.ts` (2 dic 2026; manda sobre el recetario v2 donde choquen). Blanca, integral y masa madre: 575 g de harina por pan contando la del prefermento, 74,09 %, 12 g de sal, 1.013 g de masa por pan.
  - **Masa blanca** (poolish): `clasica` y todos los panes con relleno no integrales (`nueces`, `nueces-naranja`, `kalamata`, `pasas-pistachos`, `chocolate`). Una sola masa.
  - **Masa integral 60 %** (poolish): `integral` y los rellenos `…-integral`. Una sola masa.
  - **Masa madre** (`masa-madre`): levain de T80 (120 g por pan), se amasa por separado. Levain = 120 g × panes × 1,07, refresco 1:2:2.
  - **Poolish y merma**: el 30 % de la harina de cada pan de blanca e integral va como poolish; por la noche se hacen 180 g de Ylla + 180 g de agua por pan, en un solo bote salvo que pase del 40 % de su capacidad. Las masas de poolish y de masa madre llevan un 1,5 % de merma en cada ingrediente (el pan de leche no). Los parámetros viven arriba de `src/lib/recipes.ts`.
  - **Pan de leche** (`pan-de-leche`): su propio poolish en otro bote; en la masa, 194 g de poolish por pan. Con más de 2 panes, no probado.
  - **Poolish grande** (blanca + integral): 100 g Ylla + 100 g agua por pan, levadura al 0,375 %; repartido entre los botes según su capacidad, a 50 g, con aviso si un bote pasa del 40 %.
  - **Rellenos** por pan (propuesta pendiente de probar): nueces 60 g (+ 4 g de naranja), aceitunas 80 g + romero 3 g, pasas 20 + arándanos 20 + pistachos 32 g, chocolate 50 g.
  - Banana bread, bollería y cualquier producto de la carta sin receta salen aparte, sin calcular; un id que no es de la carta, como «pan no reconocido». Los tests (`tests/recipes.test.ts`) fallan si la hidratación sale de 74,0–74,2 % (63,9–64,0 % la de leche) o si la harina no es 575 g × panes.
- **Pedidos dudosos**: un pedido sin productos o apuntado después del cierre no se suma; aparece aparte, en avisos, con lo que supondría sumarlo (poolish y masa de más).
- **Horario**: Vercel Cron llama a `/api/cron/amasado/…` a las 18:30 y 19:30 UTC; la que cae a las 20:30 de Madrid (invierno o verano) envía y la otra no repite. Cada envío queda en `production_sheets` (migración `015_production_sheets.sql`). Para otra hora entre las 20:00 y las 21:00, cambia los minutos de esas dos entradas en `vercel.json` (nunca sale antes de las 20:00 ni del cierre).
- **Variables** (Vercel, Production; opcionales):
  - `AMASADO_EMAIL`: destinatario.
  - `AMASADO_DIAS`: días en que puede salir, p. ej. `lunes,jueves`. Vacío: cualquier noche en que cierre una hornada (sigue solo los cambios de Navidad).
  - `AMASADO_LEVAIN_G`: levain por pan de masa madre (120 por defecto; 60–200). `AMASADO_STARTER_G` ya no se usa.
  - `AMASADO_LEVAIN_RATIO`: refresco del levain, masa madre : T80 : agua (`1:2:2` por defecto).
  - `AMASADO_MERMA`: merma de las masas (`1,015` por defecto). Por encima de `1,02` la hoja no se calcula.
  - `AMASADO_LEVADURA_PCT`: levadura del poolish grande (0,375 por defecto; 0,4 si reposa ~10,5 h).
  - `AMASADO_BOTES`: botes del poolish grande en litros (`4,0; 5,7` por defecto).
  - `AMASADO_RELLENOS`: cambiar gramos de un relleno por pan, en JSON, p. ej. `{"olivas_romero":{"aceitunas":70}}`. Claves: `nueces`, `nueces_naranja`, `olivas_romero`, `pasas_arandanos_pistachos`, `chocolate`.
  - `AMASADO_COPIA_MANANA=true`: copia a las 7:00 del día de amasado, solo si algún pedido ha cambiado desde la noche, con lo que ha cambiado (crons de las 5:00 y 6:00 UTC).
- **Vista previa en la terminal** (no envía nada): `npm run amasado -- --panes "clasica=3 integral=1 masa-madre=4"` o, con los pedidos reales, `npm run amasado:prod -- hornada-045`. Con `--html=hoja.html` guarda el email.

## Embudo automático

Los mismos crons envían, sin intervención, el aviso «hornada abierta» (lunes al abrir la del sábado) y el «último aviso» (jueves por la tarde) a la lista confirmada, el email «¿qué tal el pan?» con la reseña de Google al día siguiente del primer pedido, la oferta del Pan fijo tras el segundo y, el domingo, un resumen semanal a `CONTACT_EMAIL`. Al reservar hay una casilla opcional para entrar en la lista. Cada envío se registra en `email_sends` (migración `008_funnel.sql`) y no se repite. Variables: `FUNNEL_EMAILS`, `NEWSLETTER_DAYS`, `FUNNEL_MAX_PER_RUN`. Detalle, activación y captación de tráfico en `embudo-automatico.md`.

«Convida un veí»: cada cliente tiene un enlace personal (`/?ref=CÓDIGO`). El primer pedido de quien entra por él lleva un croissant de regalo y, cuando ese pedido se entrega, el siguiente pedido de quien invitó lleva otro (como mucho 2 por pedido). La web no los cobra ni los resta del cupo: los ves con la etiqueta 🎁 en `/gestio`, en «Croissants de regalo» y en el aviso «Nueva reserva». Migración `009_referrals.sql`.

## Navidad 2026 (y otras fechas especiales)

- **Calendario**: las semanas del 24 y del 31 de diciembre hay hornada el miércoles (23 y 30) y el sábado (26 y 2 de enero) como siempre, y además la del jueves 24 y la del jueves 31. Si algún día hay que mover una hornada de fecha, se hace en `bakeDateOverrides` (`src/lib/domain.ts`).
- **Reserva anticipada**: las hornadas del 24 y del 31 se crean solas el **1 de diciembre** y admiten pedidos desde ese día hasta el martes anterior a las 20:00 (el 22 y el 29), **a la vez** que la hornada de cada semana. Cada una tiene su propio cupo, copiado de la hornada semanal (25). Se reservan en `/nadal` (`/es/navidad`), con `?dia=24` o `?dia=31`; la portada enlaza ahí con un aviso naranja mientras estén abiertas. En `/gestio` elige la hornada del 24 o del 31 en el selector para ver sus pedidos. Se configuran en `earlyBakes` (`src/lib/domain.ts`). Si cambias su cupo con `bake:prod -- capacity`, no afecta a las semanales.
- **Emails**: tres envíos a la lista confirmada, definidos en `src/lib/campaigns.ts`: el 1 de diciembre (anuncio, con botones para reservar ya el 24 y el 31), el 18 (recordatorio de Nochebuena) y el 27 (recordatorio de Nochevieja). Todos llevan directamente a `/nadal`. Los dos últimos se saltan a quien ya ha pedido para ese día. Los envía la tarea diaria (~17:00) y, si un día falla, los reintenta los dos días siguientes. Cada persona recibe cada campaña una vez.
- **Panettone**: no está a la venta. El email del 1 de diciembre dice que lo estás probando y pide responder si interesa; las respuestas te llegan a ti (`CONTACT_EMAIL`). Para quitar ese párrafo, `panettoneTeaser = false` en `src/lib/campaigns.ts`. Si decides venderlo, hay que añadirlo como producto (precio, cupo y una migración), como se hizo con la bollería.

## Lista de avisos: doble opt-in

Al apuntarse, el email queda pendiente y recibe un correo con el botón «Confirmar el aviso». El enlace abre `/alta`, que pide pulsar un botón, para que los antivirus de correo que abren enlaces no confirmen por nadie. Solo los confirmados salen en la exportación. Si alguien lo vuelve a pedir estando pendiente, el correo se reenvía como mucho una vez por hora. Sin `RESEND_API_KEY` no hay forma de confirmar, así que ese despliegue apunta directamente.

## Confirmaciones, pagos y no presentados

Entrega a domicilio: los miércoles y los sábados de 12:00 a 14:00 en Sant Boi de Llobregat, Sant Just Desvern, Sant Joan Despí, Sant Feliu de Llobregat y Santa Coloma de Cervelló, sin coste de envío. Al reservar, el cliente elige «A domicilio» (municipio y dirección) o «Lo recojo en Sant Boi». Los municipios y la franja se cambian solo en `src/lib/delivery.ts`; los textos de la web, los emails y los datos estructurados los toman de ahí. La dirección se guarda en el pedido, aparece en `/gestio`, en el aviso «Nueva reserva» y en `orders -- export`.

Se paga al recibir o recoger, en efectivo o con Bizum, o con tarjeta al reservar (ver «Pago con tarjeta» abajo). El cliente ve una confirmación con su código de recogida y puede imprimirla o guardarla. Los emails al cliente (confirmación, recordatorio y aviso) van en el idioma de la página donde reservó. Se envían después de responder, así que un Resend lento no retrasa la confirmación en pantalla. Con RESEND_API_KEY y EMAIL_FROM se envía además un email HTML con la identidad de Molla (código, detalle, mapa estático enlazado a Google Maps y botón «Cómo llegar») con alternativa en texto, y un aviso «Nueva reserva» a CONTACT_EMAIL con teléfono y email clicables. Vista previa en `docs/screenshots/email-confirmacion.png`. Las imágenes se sirven desde `public/email/` del dominio, así que deben estar desplegadas; el dominio mollapa.com está verificado en Resend. Los rechazos del proveedor quedan en los logs de Vercel sin datos personales («Email rejected», «Owner notification failed»). En demo nunca se envían emails. El registro conserva SENT, FAILED, PENDING o DISABLED para que un fallo de correo no pierda un pedido confirmado. Si falla, la tarea diaria lo reintenta; si sigue en FAILED, contacta al cliente desde `/gestio`. El proveedor usa una clave idempotente. Las condiciones publicadas piden avisar antes del cierre y advierten que quien no recoja ni avise podrá tener que pagar por adelantado. El pago con tarjeta está en `payments.ts` y `checkout.ts`.

### Pago con tarjeta (Mollie)

- **Cómo se activa**: con la variable `MOLLIE_API_KEY` en Vercel (`test_…` en Preview, `live_…` en Production). Sin ella la web solo ofrece efectivo y Bizum al recibir. En la demo local, sin clave, Mollie se simula: «pagar» es un clic.
- **Qué elige el cliente**: «en efectivo al recibirlo», «con Bizum al recibirlo» o «con tarjeta, ahora». Efectivo y Bizum se confirman al momento, como siempre. Con tarjeta el pedido queda **Esperando pago** y guarda su sitio en la hornada 30 minutos mientras paga en la página de Mollie (tarjeta, Apple Pay, Google Pay o PayPal, según lo activado en Mollie). Al pagar pasa a confirmado y salen los emails. Si no paga, se anula solo y el sitio vuelve a la tienda.
- **Cómo se confirma**: Mollie avisa a `/api/payments/webhook` (solo con el id del pago; el estado se lee de Mollie con la clave secreta, así que un aviso falso no marca nada como pagado). La página a la que vuelve el cliente también pregunta a Mollie, por si el aviso no llega (en local o en una Preview protegida).
- **Pagó tarde**: si paga después de los 30 minutos y aún cabe en la hornada, el pedido vuelve a confirmarse. Si ya no cabe, se le devuelve el dinero solo y te llega un email para que le avises.
- **Cancelaciones**: si un pedido pagado con tarjeta se cancela (el cliente con su enlace o tú desde `/gestio`), Mollie le devuelve el importe y te llega un email. Si Mollie no acepta el reembolso, el pedido muestra «REEMBOLSO PENDIENTE» y te llega un aviso: hazlo a mano en el panel de Mollie.
- **En `/gestio`**: cada pedido muestra cómo se paga (efectivo, Bizum, PAGADO con tarjeta, esperando pago…). Los pedidos esperando pago no cuentan en los totales ni en la hoja de amasado.
- **No presentados**: en un pedido, «No lo ha recogido…» apunta su teléfono en la lista **Pagan con tarjeta**: desde entonces, en la web solo puede pedir pagando con tarjeta. El pedido no cambia y no se le avisa. Desde esa lista se le puede quitar. Solo se aplica si el pago con tarjeta está activado.
- **Comisiones**: las de Mollie por cada pago con tarjeta. Revisa tu tarifa en el panel de Mollie.
- **Privacidad**: añade Mollie (Mollie B.V., procesador de pagos) a `PRIVACY_PROVIDERS` (y sus versiones `_CA` y `_EN` si las usas).

## Medición

Los eventos `molla:analytics` se emiten sin datos personales. Incluyen los diez eventos: landing_view, view_current_bake, view_product, start_reservation, reservation_completed, waitlist_signup, click_instagram, click_whatsapp, click_channel, pickup_info_view. Además se cuentan en la propia base (`analytics_daily`): solo evento, canal y día, sin cookies, IP ni identificador. Se consultan en `/gestio` o con `orders -- funnel`. No distingue visitantes únicos: una misma persona que recarga cuenta dos veces. El origen sí se guarda junto con cada pedido o alta. La atribución es del enlace o la visita actual, sin cookies ni seguimiento entre sesiones.

Vercel Web Analytics (sin cookies) mide visitas, visitantes, páginas, países, referentes y parámetros `utm_*`; se carga desde el JavaScript del propio dominio, porque la CSP bloquea scripts en línea. Hay que activarlo una vez en Vercel: proyecto → Analytics → Enable. Los mismos eventos del embudo (salvo landing_view) se envían como eventos personalizados con su canal, que Vercel solo muestra en planes de pago. Canales en `src/lib/sources.ts`; el canal se conserva durante la visita y los anuncios (Meta o Google) cuentan como `ads`. Detalle, eventos y GA4 en `analitica-ga4.md`.

La tasa de repetición del resumen usa clientes con más de un pedido no cancelado. Para evaluar ventas reales, contrasta con COLLECTED. La ocupación se calcula dividiendo hogazas de la hornada por su capacidad. Los ingresos del resumen son el valor reservado, no cobros liquidados.

## Idiomas y SEO

El catalán es el idioma principal: `/`, `/pa-a-domicili`, `/recollida` y `/poolish`. El castellano vive en `/es/`, `/es/pan-a-domicilio`, `/es/recogida` y `/es/poolish`. Cada página tiene canonical propio y hreflang recíproco `ca`, `es` y `x-default` (catalán), también en el sitemap. Las URLs antiguas `/ca/…` y `/recogida` redirigen con 308 (definidas en `astro.config.mjs`). Privacidad tiene versión catalana (`/privacitat`) y castellana (`/privacidad`); sus textos legales salen de `PRIVACY_*` y `PRIVACY_*_CA`. Alta y baja de avisos, emails al cliente y mensajes de error del servidor siguen el idioma de la página (`?lang=ca`). El aviso al obrador y `/gestio` están en castellano.

## Caché y seguridad

Las páginas públicas (`/`, `/es/`, recogida, privacidad, robots y sitemap) se sirven desde la CDN de Vercel durante 60 s y se revalidan en segundo plano, así que un pico de visitas no llega a la base. El contador de la hornada se refresca desde `/api/bake` al cargar. Las API, `/alta`, `/baja` y `/gestio` no se cachean. La clave de idempotencia de cada reserva se genera en el navegador. En producción se envía una Content-Security-Policy que solo permite recursos del propio dominio.

Portada editorial: «Pa artesà ✳ per encàrrec» en dos pesos (cada palabra se dimensiona según su longitud para que catalán y castellano ocupen lo mismo), subtítulo con Sant Boi, entrada en primera persona, fila con dos fotos reales (panadero y hogazas con el azulejo) y la hornada en vivo como panel azul, y una línea de palabras clave.

## Entornos

Producción (`www.mollapa.com`) tiene `LIVE_ORDERS=true`. Preview también, pero contra `molla_dev` y sin envío de emails (ver «Entornos y bases de datos»).

## Marca

`npm run brand` regenera con la tipografía de la web el wordmark del email (`public/email/molla-crema.png`) y los iconos (`favicon-48.png`, `apple-touch-icon.png`, `icon-512.png`). Ejecutarlo solo si cambia la marca.

## Canal de WhatsApp y perfil de Google

Dos variables opcionales del entorno Production de Vercel (y `.env` para los scripts):

- `WHATSAPP_CHANNEL_URL`: enlace del canal (`https://whatsapp.com/channel/…`; cualquier otro valor se ignora). Muestra «Canal de WhatsApp» en el pie y junto al aviso de hornadas, añade un botón al email de confirmación y lo incluye en los datos estructurados (`sameAs`). Cópialo desde el canal → Compartir → Copiar enlace.
- `GOOGLE_PROFILE_URL`: enlace público del Perfil de Empresa de Google (https). Solo va a `sameAs`.

Tras añadir una variable hay que volver a desplegar. Cada clic en el canal cuenta como evento `click_channel`.

## Tarjetas con QR

`npm run qr` genera `exports/targetes-qr.pdf`: A4 con cuatro tarjetas A6 por campaña (por defecto `entrega`, `santjust` y `santboi`), con un QR a `/pa-a-domicili?utm_source=qr&utm_campaign=<campaña>`. Con `WHATSAPP_CHANNEL_URL` definida (o `--channel=<enlace>`) añade un segundo QR al canal. Otras campañas: `npm run qr -- --campaigns=cafe,mercat --out=exports/otra.pdf`. Escanea cada QR con el móvil antes de imprimir.

## Coste de envío y Barcelona

Todo vive en `src/lib/delivery.ts` (`shippingRates`, `FREE_SHIPPING_BAIX`, `FREE_SHIPPING_BARCELONA`, `BARCELONA_MINIMUM`); los textos de la web y los emails se generan a partir de esos números.

| Zona                         | Envío  | Gratis desde | Pedido mínimo | Días                  |
| ---------------------------- | ------ | ------------ | ------------- | --------------------- |
| Recogida en Sant Boi         | gratis | —            | —             | miércoles y sábado    |
| Zona 1 (Baix Llobregat)      | 1 €    | 20 €         | —             | miércoles y sábado    |
| Zonas 2 y 3 (Baix Llobregat) | 1,50 € | 20 €         | —             | miércoles y sábado    |
| Zona 4: Barcelona            | 3,50 € | 35 €         | 15 €          | solo sábado (12–14 h) |

- Las entregas del Pan fijo nunca pagan envío. Un Pan fijo en Barcelona solo puede ser de sábado y de 15 € por entrega como mínimo.
- El envío va incluido en el total del pedido (`total`) y se guarda aparte en `shipping`. Los pedidos anteriores a este cambio no tienen `shipping` y siguen siendo gratis aunque se editen.
- Desde /gestio puedes anotar a mano cualquier pedido de Barcelona, también en miércoles o por debajo del mínimo; el envío se calcula igual. Al editar un pedido, el envío se recalcula.
- En /gestio, «Envíos cobrados» suma el envío de la hornada. El CSV de `npm run orders` lleva la columna `shipping`.

## Pan fijo (suscripción semanal)

Un cliente elige cantidad, día (miércoles o sábado), frecuencia (cada semana o cada dos) y entrega en `/pa-fix` (`/es/pan-fijo`) y no vuelve a reservar. Puede llevar cualquier pan de la carta (también en integral o con masa madre), bollería y banana bread: hay cuatro planes hechos (`standingPlans` en `src/lib/config.ts`) y «A tu medida». También puede elegir plan, frecuencia y día en el bloque azul «Pan fijo» de la portada, que se abre al tocarlo y lleva al alta con todo marcado. Paga con tarjeta automática o al recibir.

**Pago con tarjeta.**

- En el alta el cliente autoriza su tarjeta en Mollie con 0 €: ese día no se cobra nada. Mollie guarda la tarjeta; aquí solo se guardan la marca y las cuatro últimas cifras. Hasta que la autoriza no se le prepara nada, y un alta sin terminar se borra a los dos días.
- Cada entrega se cobra sola al cerrar la hornada (`/api/cron/cycle` cada noche, y de respaldo `/api/cron/daily`). Quien salta antes del cierre no paga, así que no hay devoluciones.
- Si la tarjeta no pasa, el pedido sigue adelante y se cobra al entregar: el cliente recibe un email con el enlace para cambiarla, a ti te llega otro y `/gestio` lo marca.
- El 4.º pan gratis se descuenta solo en los que pagan con tarjeta. Cuenta cualquier hogaza, y la gratis es la más barata de esa entrega. En los que pagan al recibir lo sigues aplicando tú.
- Al darse de baja se anula la autorización en Mollie.
- Requisito: la cuenta de Mollie debe tener activas las tarjetas para pagos recurrentes. Sin `MOLLIE_API_KEY` solo se ofrece pagar al recibir.

**Cómo funciona.**

- Al unirse se coloca su primer pedido en la hornada abierta, si es de su día y hay hueco, y recibe un email de bienvenida con su enlace privado.
- Cada vez que se abre una hornada, `/api/cron/cycle` (y de respaldo `/api/cron/daily`) crea un pedido normal por cada pan fijo activo, **antes** de que nadie más pueda coger las hogazas, y envía su confirmación con código.
- Si el cupo no alcanza, ese pan fijo no se coloca, el cliente recibe un aviso, no se le cobra nada y sigue activo la semana siguiente.
- Un pan fijo quincenal descansa la semana siguiente a su último pedido no cancelado.
- Cada pan fijo es del miércoles o del sábado. Saltar una semana se puede hasta el cierre de esa hornada: el lunes a las 20:00 para el miércoles y el jueves a las 20:00 para el sábado.
- `/gestio` muestra el objetivo de panes fijos por semana (`STANDING_GOAL_LOAVES` en `src/lib/config.ts`; uno quincenal cuenta como medio) y la lista «Ofrecer pan fijo»: quien ya ha recibido algún pedido y no tiene pan fijo, con un enlace de WhatsApp con la propuesta escrita.
- Cada hornada se procesa una sola vez por suscripción, así que repetir el trabajo no duplica pedidos.

**Cancelar, lo más fácil posible.** Todos los enlaces son privados (token) y llevan a una página con un botón; el cambio solo ocurre al pulsarlo, así un antivirus de correo que abra el enlace no cancela nada.

- Cada email de confirmación de un pedido suelto lleva «Cancelar el pedido» (`/comanda?token=…`), válido hasta el cierre de su hornada (lunes o jueves a las 20:00).
- El email de cada entrega del pan fijo lleva «Saltar esta semana» (mismo enlace) y «Gestionar mi pan fijo».
- `/subscripcio?token=…` permite saltar la entrega, pausar, reanudar o darse de baja, cada cosa con un clic. Pausar o darse de baja cancelan también el pedido abierto de esa semana.
- Después del cierre ya no se cancela con el enlace (el pan está en marcha); la página ofrece WhatsApp y email.
- Tú recibes un email por cada alta, salto, pausa, baja o cancelación.

**Para ti.**

- `/gestio/pa-fix`, pestaña «Pan fijo»: con **Modificar** cambias los panes, la frecuencia, día, entrega, datos y forma de pago. Puedes aplicarlo también al pedido abierto de esta semana y avisar al cliente por email. Si en la hornada no cabe el cambio, el pedido de esta semana sigue igual y el cambio empieza en el siguiente. También puedes saltar la próxima entrega. Poner una tarjeta solo puede hacerlo el cliente, desde su enlace privado.
- En la misma pestaña: lista de quién está suscrito (nombre, teléfono con WhatsApp, email, pedido, frecuencia y entrega), con botones **Pausar / Reanudar** y **Dar de baja** (pide confirmar). Pausar o dar de baja cancela también el pedido abierto de esa semana. Además muestra los totales y una etiqueta «Pan fijo» en sus pedidos. Revisa que la suma de hogazas fijas quepa en el cupo de la hornada.
- `npm run orders:prod -- subs` lista los suscriptores.
- `npm run orders:prod -- subpause|subresume|subcancel ana@example.com --yes` cambia un pan fijo si el cliente te lo pide por WhatsApp (pausar o cancelar también cancela su pedido abierto).
- `purge` anonimiza además las altas de pan fijo canceladas hace más de N meses.

Las migraciones (como `006_standing_orders.sql`) se aplican solas en el build de Production de Vercel, antes de que el código nuevo entre en servicio. Deben ser compatibles con la versión anterior.

**Pruebas con PostgreSQL.** `TEST_DATABASE_URL=postgres://… npm test` ejecuta además `tests/subscriptions.db.test.ts` contra una base con las migraciones aplicadas (vacía las tablas de pedidos: no la apuntes a producción).

## Variables de entorno de Vercel

Se configuran en Vercel → proyecto → Settings → Environment Variables, marcando **Production** (y Preview si las quieres allí), y hay que **redesplegar** después. Sin valor, la función correspondiente simplemente no se muestra.

| Variable               | Valor                                                    | Para qué                                                                                  |
| ---------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `WHATSAPP_NUMBER`      | `34649907912` (con prefijo de país, sin `+` ni espacios) | Botón «Reservar por WhatsApp», «Tengo una pregunta» y teléfono en los datos estructurados |
| `WHATSAPP_CHANNEL_URL` | enlace del canal (`https://whatsapp.com/channel/…`)      | Botón del canal en el pie, junto al aviso y en el email de confirmación                   |
| `GOOGLE_PROFILE_URL`   | enlace público del Perfil de Empresa de Google           | Datos estructurados (`sameAs`)                                                            |
| `PA_FIX_VOUCHER`       | `false` para quitar el vale                              | Vale del pan fijo: el 4.º pan corre de tu cuenta (por defecto activo)                     |
| `ADMIN_PASSWORD`       | 16 caracteres o más                                      | Contraseña de `/gestio`                                                                   |
| `FUNNEL_EMAILS`        | `false` para apagarlo (por defecto activo)               | Emails automáticos del embudo (avisos, «¿qué tal?», Pan fijo, resumen)                    |
| `NEWSLETTER_DAYS`      | `6` (sábado) o `3,6`                                     | Hornadas que se anuncian a la lista                                                       |
| `FUNNEL_MAX_PER_RUN`   | `80` (plan gratuito de Resend)                           | Tope de emails del embudo por ejecución                                                   |
| `REFERRAL_GIFT`        | `false` para apagarlo (por defecto activo)               | «Convida un veí»: croissant de regalo para el invitado y para quien invita                |

## Vale del pan fijo

La promoción del banana bread de regalo en la primera comanda terminó: la web, los emails y `/gestio` ya no la mencionan. Quien quiera banana bread lo añade a su pedido.

Lo que sigue es el vale del pan fijo. Con la primera comanda de cada cliente (por email, sin contar las canceladas) entregas **la tarjeta con el vale**. El vale es solo para el Pan fijo, no para pedidos sueltos: cuando le hayas entregado 3 panes, el 4.º corre de tu cuenta. Cuentan panes, no entregas: con 2 panes por entrega, el 4.º cae en la segunda. Saltar una semana no lo hace perder. La web anuncia el vale en el bloque Pa fix y en `/pa-fix`; el email de confirmación de la primera comanda lo menciona y a ti te llega en el aviso «Nueva reserva» y como etiqueta «Primera · vale pan fijo» en `/gestio`. En los que pagan con tarjeta, el 4.º pan se descuenta solo. En los que pagan al recibir la web no lleva la cuenta: el descuento lo aplicas tú, a mano, al cobrar el 4.º pan entregado. `PA_FIX_VOUCHER=false` lo quita.

## Combina Molla (prueba de 3-4 semanas)

Debajo de la carta, tres combinaciones: **El desayuno** (1 hogaza + 1 croissant, 7,20 €), **El capricho** (1 hogaza + 1 xocomolla, 7,50 €) y **Para compartir** (2 hogazas + 1 croissant + 1 xocomolla, 14,70 €). No son ofertas: el precio es la suma de las piezas, sin descuento ni envío gratis, y las piezas siguen a la venta por separado. El botón solo rellena el mismo pedido de siempre, en cualquier hornada. Las combinaciones y sus piezas se definen en `src/components/Home.astro` (`combos`) y los textos en `src/lib/i18n.ts` (`combos`). Cada foto enseña exactamente las piezas de su combinación: El desayuno y Para compartir son las fotos que aportó el obrador el 1/11/2026 (la del desayuno es vertical y `scripts/combo-photos.mjs` la recorta a la franja con la hogaza y el croissant); El capricho sigue siendo una escena compuesta con IA (Nano Banana Pro) a partir de las fotos reales. Los originales están en `assets/combos/`; `scripts/combo-photos.mjs` los recorta a 5:4 y `npm run photos` los rehace.

Para decidir si se quedan, compara al cabo de 3-4 semanas:

- En `/gestio`, «Últimos 28 días»: «Añaden …» cuenta cuántas veces se añade cada combinación y «Reservan con combinación» cuántas reservas confirmadas conservan todas las piezas de alguna. Compáralo con «Reservan».
- Ticket medio: `npm run orders:prod` da `averageOrderCents`. Anota el valor antes de publicar y compáralo con el de las semanas de prueba, mejor por el mismo día de la semana (miércoles con miércoles, sábado con sábado).

Si no se eligen o el ticket medio no sube, se quitan borrando la sección.
