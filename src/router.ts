// Hash router: GitHub Pages has no SPA fallback, so #/receipts always resolves.
export const tabs = ['list', 'receipts', 'spending', 'more'] as const;
export type Tab = (typeof tabs)[number];

export function parse(hash: string): Tab {
  const name = hash.replace(/^#\/?/, '').split('/')[0];
  return (tabs as readonly string[]).includes(name) ? (name as Tab) : 'list';
}
