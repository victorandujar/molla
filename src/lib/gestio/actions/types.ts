// An action of the owner's panel: a form posted with `action=…`. It answers
// with a short code for the page to explain (see notices.ts) and the place
// on the page to come back to.
export type Outcome = {
  ok: boolean;
  query: Record<string, string>;
  hash?: string;
};
export type ActionContext = { origin: string };
export type Action = (form: FormData, ctx: ActionContext) => Promise<Outcome>;

export const field = (form: FormData, name: string) =>
  String(form.get(name) || '');
// Every field of the form as text, for the order schema.
export const fields = (form: FormData) =>
  Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
