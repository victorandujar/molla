// The breads of an order in the owner's panel, one card per bread and, in
// each card, a few lines: how many, on which dough (white or wholegrain) and
// with which ferment (poolish or sourdough, 1 € more). The form posts the
// lines; `breadFields` turns them into the product fields of the order
// schema (one field per product id, see domain.ts).
import { productById } from '../config';

export type PanelBread = {
  id: string;
  name: string;
  // Offered on white or wholegrain dough (id + «-integral»).
  dough: boolean;
  // Offered with poolish or sourdough (id + «-masa-madre»).
  ferment: boolean;
};

export const panelBreads: PanelBread[] = (
  [
    ['clasica', false, false],
    ['masa-madre', false, false],
    ['integral', false, true],
    ['kalamata', true, true],
    ['nueces', true, true],
    ['nueces-naranja', true, false],
    ['chocolate', true, false],
    ['pasas-pistachos', true, false],
    ['pan-de-leche', false, false],
    ['pa_de_coca', false, false],
    ['pa_de_coca_pack', false, false],
  ] as const
).map(([id, dough, ferment]) => ({
  id,
  name: productById(id)!.name,
  dough,
  ferment,
}));

// The product of a bread with these choices.
export const productOf = (
  b: PanelBread,
  wholegrain: boolean,
  sourdough: boolean,
) =>
  `${b.id}${b.dough && wholegrain ? '-integral' : ''}${b.ferment && sourdough ? '-masa-madre' : ''}`;

// Each product with its bread and choices, read back from an order.
const variants = panelBreads.flatMap((b) =>
  [false, true].flatMap((wholegrain) =>
    [false, true]
      .filter((s) => !s || b.ferment)
      .filter(() => !wholegrain || b.dough)
      .map((sourdough) => ({
        product: productOf(b, wholegrain, sourdough),
        bread: b.id,
        wholegrain,
        sourdough,
      })),
  ),
);
// Lines per card: one per way the bread is made (four for nueces: white or
// wholegrain, poolish or sourdough), so any order fits.
export const linesOf = (b: PanelBread) =>
  variants.filter((v) => v.bread === b.id).length;
export const variantOf = (product: string) =>
  variants.find((v) => v.product === product);
export const panelProducts = variants.map((v) => v.product);
export const productsOf = (bread: string) =>
  variants.filter((v) => v.bread === bread).map((v) => v.product);

// The order schema's field for a product: the first three loaves have
// their own names, the rest are their id.
export const fieldOf = (product: string) =>
  product === 'clasica'
    ? 'quantity'
    : product === 'masa-madre'
      ? 'sourdough'
      : product === 'integral'
        ? 'wholegrain'
        : product;

export const lineName = (bread: string, line: number, what: string) =>
  `l-${bread}-${line}-${what}`;

// The lines of a posted form as product fields, every product present (0
// when not ordered). A line with an unknown choice counts as the plain one.
export function breadFields(form: FormData): Record<string, string> {
  const out: Record<string, number> = {};
  for (const p of panelProducts) out[fieldOf(p)] = 0;
  for (const b of panelBreads)
    for (let i = 0; i < linesOf(b); i++) {
      const get = (what: string) =>
        String(form.get(lineName(b.id, i, what)) || '');
      const n = Math.floor(Number(get('n')) || 0);
      if (n <= 0) continue;
      const f = fieldOf(
        productOf(b, get('masa') === 'integral', get('fermento') === 'mm'),
      );
      out[f] = (out[f] ?? 0) + n;
    }
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => [k, String(v)]),
  );
}

// An order's loaves as the lines of each card: one line per product it
// has, the rest empty (white, poolish).
export type Line = { n: number; wholegrain: boolean; sourdough: boolean };
export function linesFor(
  counts: Record<string, number>,
): Record<string, Line[]> {
  const out: Record<string, Line[]> = {};
  for (const b of panelBreads) {
    const filled = variants
      .filter((v) => v.bread === b.id && (counts[v.product] ?? 0) > 0)
      .map((v) => ({
        n: counts[v.product]!,
        wholegrain: v.wholegrain,
        sourdough: v.sourdough,
      }));
    const lines = filled.slice(0, linesOf(b));
    while (lines.length < linesOf(b))
      lines.push({ n: 0, wholegrain: false, sourdough: false });
    out[b.id] = lines;
  }
  return out;
}
