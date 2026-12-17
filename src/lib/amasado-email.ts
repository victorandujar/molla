// Email de la hoja de amasado. Se lee en el orden en que se trabaja:
// resumen, esta noche, mañana masa por masa, reparto por sabor, toppings,
// despensa, comprobación, hornadas, avisos y, al final, el margen por merma.
// En castellano; solo para el obrador. Si alguna masa no cuadra, no lleva
// cifras: solo el aviso.
import {
  extraFor,
  fmt,
  grams,
  groupCounts,
  loavesIn,
  recipeTitles,
  type Sheet,
} from './recipes';

export type Doubtful = {
  code: string;
  reason: string;
  items: string;
  // Lo que pidió, para calcular lo que supondría sumarlo.
  counts?: Record<string, number>;
};
export type SheetMeta = {
  bakeNumber: string;
  // Fechas de Madrid, AAAA-MM-DD.
  kneadDate: string;
  bakeDate: string;
  doubtful: Doubtful[];
  // Solo en la copia de la mañana: qué ha cambiado desde la noche anterior.
  changes?: string[];
};

// «martes 1 dic»
export const dayName = (date: string) =>
  new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(',', '')
    .replace('.', '');
const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T12:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);

const loaves = (n: number) => `${n} ${n === 1 ? 'pan' : 'panes'}`;

export function sheetSubject(sheet: Sheet, meta: SheetMeta) {
  const g = groupCounts(sheet);
  const parts = [
    g.A ? `${g.A} de cada semana` : '',
    g.B ? `${g.B} integral` : '',
    g.C ? `${g.C} masa madre` : '',
    g.relleno ? `${g.relleno} con relleno` : '',
    g.leche ? `${g.leche} de leche` : '',
  ].filter(Boolean);
  const prefix = [
    sheet.ok ? '' : '⚠ NO CUADRA · ',
    meta.changes ? 'CAMBIOS · ' : '',
  ].join('');
  return `${prefix}molla. · Amasado ${dayName(meta.kneadDate)} · ${loaves(loavesIn(sheet))}${parts.length ? ` (${parts.join(' · ')})` : ''}`;
}

// ---- Contenido común: bloques con párrafos y tablas ------------------------

type Table = {
  caption?: string;
  head?: string[];
  rows: string[][];
  notes?: string[];
};
type Block = {
  // Sin título: una línea suelta (el margen por merma, al final).
  title?: string;
  tone?: 'warn' | 'quiet';
  paragraphs: string[];
  tables: Table[];
};

function blocks(sheet: Sheet, meta: SheetMeta): Block[] {
  const out: Block[] = [];
  const problems = sheet.warnings.filter((w) => w.startsWith('NO CUADRA'));
  const notices = sheet.warnings.filter((w) => !w.startsWith('NO CUADRA'));

  if (meta.changes)
    out.push({
      title: 'Ha cambiado desde anoche',
      tone: 'warn',
      paragraphs: [
        ...meta.changes,
        'Las cantidades de abajo ya incluyen el cambio. El poolish y el levain de anoche se hicieron con las cifras anteriores: mira si te llegan.',
      ],
      tables: [],
    });
  if (!sheet.ok)
    out.push({
      title: '⚠ No cuadra: hoja sin cifras',
      tone: 'warn',
      paragraphs: [
        ...problems,
        'No te mando las cantidades para no pesar con datos dudosos. Revisa las recetas o los parámetros (AMASADO_*) y vuelve a pedir la hoja desde el panel.',
      ],
      tables: [],
    });

  // 1. Resumen
  out.push({
    title: 'Resumen',
    paragraphs: [
      `Amasas el ${dayName(meta.kneadDate)} y se hornea y entrega el ${dayName(meta.bakeDate)} (hornada ${meta.bakeNumber}).`,
      ...(loavesIn(sheet)
        ? []
        : ['Ningún pan con receta: esta vez no hay nada que amasar.']),
    ],
    tables: [
      {
        rows: [
          ...sheet.counts.map((c) => [
            `${recipeTitles[c.key]}${c.integral ? ' · integral' : ''}${c.sourdough ? ' · masa madre' : ''}`,
            `${c.n}`,
          ]),
          ...(sheet.counts.length > 1 ? [['Total', `${loavesIn(sheet)}`]] : []),
        ],
      },
      ...(sheet.uncalculated.length
        ? [
            {
              caption: 'Aparte, sin receta aquí (no se calcula)',
              rows: sheet.uncalculated.map((u) => [u.name, `${u.n}`]),
            },
          ]
        : []),
    ],
  });

  if (sheet.ok) {
    // 2. Esta noche
    out.push({
      title: `Esta noche (${dayName(dayBefore(meta.kneadDate))})`,
      paragraphs: sheet.tonight.length
        ? []
        : ['Esta noche no hay nada que preparar.'],
      tables: sheet.tonight.map((p) => ({
        caption: p.title,
        rows: p.lines.map((l) => [l.label, grams(l.total, l.ingredient)]),
        notes: p.notes,
      })),
    });

    // 3. Mañana, una masa por bloque
    if (sheet.doughs.length)
      out.push({
        title: `Mañana, masa por masa (${dayName(meta.kneadDate)})`,
        paragraphs: [
          'Agua de la masa a ~31 °C para que la masa quede a 24–25 °C (cocina a ~18 °C). Prueba del dedo: si rebota despacio, está en su punto.',
          ...(sheet.bakes.loaves
            ? [
                'Hogazas: mezcla ~10:00 · bloque ~5 h · formado ~15:30–16:30 · nevera ~15 h · horno ~8:00–9:00.',
              ]
            : []),
        ],
        tables: sheet.doughs.map((d) => ({
          caption: `${d.title} · ${loaves(d.n)}`,
          rows: [
            ...d.lines.map((l) => [l.label, grams(l.total, l.ingredient)]),
            ['Masa total', grams(d.mass)],
          ],
          notes: d.notes,
        })),
      });

    // 4. Reparto por sabor
    // Las masas con más de un sabor (la masa madre, si lleva relleno).
    const split = sheet.doughs.filter(
      (d) =>
        d.key === 'blanca' ||
        d.key === 'integral' ||
        (d.key !== 'leche' && d.flavors.length > 1),
    );
    if (split.length)
      out.push({
        title: 'Reparto de la masa por sabor (tercer pliegue)',
        paragraphs: [
          'Pesa y divide la masa en el tercer pliegue: cada sabor se lleva 1.013 g por pan y su relleno.',
        ],
        tables: split.map((d) => ({
          caption: d.title,
          head: ['Sabor', 'Masa', 'Relleno', 'Pieza'],
          rows: d.flavors.map((f) => [
            `${f.title} × ${f.n}`,
            grams(f.dough),
            f.toppings.length
              ? grams(f.toppings.reduce((a, t) => a + t.total, 0))
              : '—',
            grams(f.piece),
          ]),
          notes: d.flavors.map((f) =>
            f.toppings.length
              ? `${f.title}: pieza = ${fmt(1013)} g de masa + ${fmt(f.toppingPerLoaf)} g de relleno = ${grams(f.piece)}. Relleno total: ${f.toppings.map((t) => `${grams(t.total)} ${t.label.toLowerCase()}`).join(' + ')}.`
              : `${f.title}: pieza = ${fmt(1013)} g de masa, sin relleno.`,
          ),
        })),
      });

    // 5. Mise en place de toppings
    if (sheet.toppings.length)
      out.push({
        title: 'Mise en place de toppings',
        paragraphs: [],
        tables: [
          {
            rows: sheet.toppings.map((t) => [t.label, grams(t.total)]),
          },
        ],
      });

    // 6. Despensa
    if (sheet.pantry.length)
      out.push({
        title: 'Despensa: todo lo que sacas',
        paragraphs: [
          'Hoy: poolish y levain de esta noche. Mañana: masas, toppings y lo de pintar (el poolish y el levain ya no se vuelven a pesar).',
        ],
        tables: [
          {
            head: ['Ingrediente', 'Hoy', 'Mañana'],
            rows: sheet.pantry.map((r) => [
              r.label,
              r.tonight ? grams(r.tonight, r.ingredient) : '—',
              r.tomorrow ? grams(r.tomorrow, r.ingredient) : '—',
            ]),
          },
        ],
      });

    // 7. Comprobación
    if (sheet.checks.length)
      out.push({
        title: 'Comprobación por masa',
        tone: 'quiet',
        paragraphs: [
          'Harina y agua de lo que pesas (con la merma), contando lo del poolish o el levain. Hidratación = agua ÷ harina × 100: 74,09 % en blanca, integral y masa madre (±0,1 % por el redondeo); 63,9–64 % en el pan de leche.',
        ],
        tables: [
          {
            head: ['Masa', 'Harina', 'Agua', 'Hidrat.', 'Por pan'],
            rows: sheet.checks.map((c) => [
              `${c.ok ? (c.roundingOk ? '✓' : '≈') : '✗'} ${c.title}`,
              grams(Math.round(c.weighedFlour * 10) / 10),
              grams(Math.round(c.weighedWater * 10) / 10),
              `${fmt(c.weighedHydration, 2)} %`,
              grams(Math.round(c.perLoaf)),
            ]),
            notes: sheet.checks.map(
              (c) =>
                `${c.title}: harina = ${c.flourCalc} (receta: ${fmt(c.expectedFlour)}). Agua = ${c.waterCalc}. Masa total ${grams(Math.round(c.mass))}.`,
            ),
          },
        ],
      });

    // 8. Hornadas
    const b = sheet.bakes;
    const oven = [
      ...(b.loaves
        ? [
            `Rofco B20: ${b.loaves} ${b.loaves === 1 ? 'hogaza' : 'hogazas'} ÷ ${b.perBake} por hornada = ${b.rounds} ${b.rounds === 1 ? 'hornada' : 'hornadas'}.`,
          ]
        : []),
      ...(b.leche || sheet.uncalculated.length
        ? [
            `${[
              ...(b.leche ? [`Pan de leche (${b.leche})`] : []),
              ...sheet.uncalculated.map((u) => `${u.name} (${u.n})`),
            ].join(', ')}: aparte, en el RMG a 170 °C.`,
          ]
        : []),
    ];
    if (oven.length)
      out.push({ title: 'Hornadas', paragraphs: oven, tables: [] });
  }

  // 9. Avisos
  const doubtful = meta.doubtful.map((d) => {
    const extra = d.counts ? extraFor(d.counts, sheet.settings) : [];
    return [
      d.code,
      `${d.reason}: ${d.items}${extra.length ? `. Si lo sumas: ${extra.join(', ')}.` : ''}`,
    ];
  });
  if (notices.length || doubtful.length)
    out.push({
      title: 'Avisos',
      tone: doubtful.length ? 'warn' : 'quiet',
      paragraphs: notices,
      tables: doubtful.length
        ? [
            {
              caption: 'Pedidos dudosos (NO están sumados arriba)',
              rows: doubtful,
            },
          ]
        : [],
    });

  // 10. Margen por merma
  if (sheet.ok && sheet.loss.dough)
    out.push({
      tone: 'quiet',
      paragraphs: [
        `Margen por merma incluido: +${fmt(sheet.loss.dough)} g de masa en total (≈ ${fmt(sheet.loss.flour)} g de harina)`,
      ],
      tables: [],
    });
  return out;
}

// ---- Texto y HTML ------------------------------------------------------------

export function sheetText(sheet: Sheet, meta: SheetMeta) {
  const lines: string[] = [];
  for (const b of blocks(sheet, meta)) {
    lines.push('', ...(b.title ? [b.title.toUpperCase(), ''] : []));
    for (const p of b.paragraphs) lines.push(p);
    for (const t of b.tables) {
      if (t.caption) lines.push('', t.caption);
      if (t.head) lines.push(`  ${t.head.join(' · ')}`);
      for (const r of t.rows) lines.push(`  ${r.join(' · ')}`);
      for (const n of t.notes || []) lines.push(`  - ${n}`);
    }
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );

export function sheetHtml(sheet: Sheet, meta: SheetMeta) {
  const cell =
    'padding:7px 4px;border-bottom:1px solid #eee3d1;text-align:left;vertical-align:top';
  const num = `${cell};text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:600`;
  const body = blocks(sheet, meta)
    .map((b) => {
      const box =
        b.tone === 'warn'
          ? 'background:#fdecea;border:1px solid #e0a59e;padding:12px 14px;border-radius:10px;'
          : '';
      const size = b.tone === 'quiet' ? 'font-size:14px;color:#4a3d30;' : '';
      const paras = b.paragraphs
        .map((p) => `<p style="margin:6px 0">${esc(p)}</p>`)
        .join('');
      const tables = b.tables
        .map((t) => {
          const head = t.head
            ? `<thead><tr>${t.head
                .map(
                  (h, i) =>
                    `<th style="${i ? num : cell};color:#7a6650;font-size:13px">${esc(h)}</th>`,
                )
                .join('')}</tr></thead>`
            : '';
          const rows = t.rows
            .map(
              (r) =>
                `<tr>${r
                  .map((c, i) => `<td style="${i ? num : cell}">${esc(c)}</td>`)
                  .join('')}</tr>`,
            )
            .join('');
          const table = rows
            ? `<table style="border-collapse:collapse;width:100%;font-size:15px">${head}<tbody>${rows}</tbody></table>`
            : '';
          const notes = (t.notes || [])
            .map((n) => `<li style="margin:4px 0">${esc(n)}</li>`)
            .join('');
          return `${t.caption ? `<h3 style="font-size:16px;margin:18px 0 4px;color:#2b2118">${esc(t.caption)}</h3>` : ''}${table}${notes ? `<ul style="margin:8px 0 0;padding-left:18px;color:#6b5a45;font-size:13px">${notes}</ul>` : ''}`;
        })
        .join('');
      const title = b.title
        ? `<h2 style="font-size:19px;margin:0 0 8px;color:#2b2118">${esc(b.title)}</h2>`
        : '';
      return `<section style="margin:0 0 26px;${box}${size}">${title}${paras}${tables}</section>`;
    })
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(sheetSubject(sheet, meta))}</title></head><body style="margin:0;background:#f6f1e7;color:#2b2118;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;line-height:1.45"><div style="max-width:640px;margin:0 auto;padding:20px 16px;background:#fffdf8">${body}</div></body></html>`;
}

export const sheetEmail = (sheet: Sheet, meta: SheetMeta) => ({
  subject: sheetSubject(sheet, meta),
  text: sheetText(sheet, meta),
  html: sheetHtml(sheet, meta),
});
