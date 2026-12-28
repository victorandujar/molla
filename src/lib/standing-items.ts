// What a pa fix brings each time, line by line, in the customer's language.
import { bananaSplit, standingExtras, type StandingItems } from './domain';
import { priceFor } from './config';
import { extraBreadName, ui, type Lang } from './i18n';

const nameOf = (lang: Lang, product: string) => {
  const names = ui[lang].catalog;
  const own: Record<string, string> = {
    clasica: names.loaf,
    'masa-madre': names.sourdough,
    integral: names.wholegrain,
    banana: names.bananaWhole,
    'banana-mitad': names.bananaHalf,
    croissant: names.croissant,
    'pain-au-chocolat': names.pain,
  };
  return own[product] ?? extraBreadName(lang, product);
};
export function standingLines(sub: StandingItems, lang: Lang): string[] {
  const { whole, half } = bananaSplit(sub.banana);
  return (
    [
      ['clasica', sub.quantity],
      ...standingExtras
        .filter((e) => sub.extras?.[e.field])
        .map((e) => [e.product, sub.extras![e.field]!]),
      ['banana', whole],
      ['banana-mitad', half],
    ] as [string, number][]
  )
    .filter(([, n]) => n > 0)
    .map(([product, n]) => `${n} × ${nameOf(lang, product)}`);
}
// The rows to choose from: the plain breads first, then the same ones on
// wholegrain dough or with sourdough, then pastries. A pack of pa de coca is
// two pieces (paired at the pack's price), so it has no row of its own.
export const standingRows = (lang: Lang) =>
  [
    { field: 'quantity', product: 'clasica', available: true },
    ...standingExtras.filter((e) => e.product !== 'pa_de_coca_pack'),
  ].map((e) => ({
    ...e,
    name: nameOf(lang, e.product),
    price: priceFor(e.product),
    group: ['croissant', 'pain-au-chocolat'].includes(e.product)
      ? ('pastry' as const)
      : /-integral$|-masa-madre$/.test(e.product)
        ? ('variant' as const)
        : ('bread' as const),
  }));
