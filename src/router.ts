// Hash router: GitHub Pages has no SPA fallback, so #/receipts/abc always resolves.
export const tabs = ['list', 'receipts', 'spending', 'more'] as const;
export type Tab = (typeof tabs)[number];
export type Route = { tab: Tab; rest: string[] };

export function parse(hash: string): Route {
  const [name, ...rest] = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return (tabs as readonly string[]).includes(name) ? { tab: name as Tab, rest } : { tab: 'list', rest: [] };
}

export const go = (path: string) => (location.hash = '#/' + path);
