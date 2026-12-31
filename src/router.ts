// Hash router: GitHub Pages has no SPA fallback, so #/receipts/abc always resolves.
// shortcut: only screens with real content exist; List and More return with the shopping list and catalogue phases.
// Backup isn't in the tab bar: it's reached from Receipts until a More tab exists.
export const tabs = ['receipts', 'spending', 'backup'] as const;
export type Tab = (typeof tabs)[number];
export type Route = { tab: Tab; rest: string[] };

export function parse(hash: string): Route {
  const [name, ...rest] = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return (tabs as readonly string[]).includes(name) ? { tab: name as Tab, rest } : { tab: 'receipts', rest: [] };
}

export const go = (path: string) => (location.hash = '#/' + path);

/** The receipt editor is a full-screen modal over whatever was open. */
export const isEditor = (r: Route) => r.tab === 'receipts' && (r.rest[0] === 'new' || r.rest[1] === 'edit');

export type Transition = 'push' | 'pop' | 'modal-in' | 'modal-out' | 'none';
/** Spatial navigation: deeper slides in from the right, back slides out to the right, modals rise and fall. */
export function transition(from: Route, to: Route): Transition {
  if (isEditor(to) !== isEditor(from)) return isEditor(to) ? 'modal-in' : 'modal-out';
  const opensBackup = (a: Route, b: Route) => a.tab === 'receipts' && !a.rest.length && b.tab === 'backup';
  if (opensBackup(from, to)) return 'push';
  if (opensBackup(to, from)) return 'pop';
  if (from.tab !== to.tab || isEditor(to)) return 'none';
  return to.rest.length > from.rest.length ? 'push' : to.rest.length < from.rest.length ? 'pop' : 'none';
}
