// The receipt editor is the heaviest screen, so it isn't in the app shell. Loading it once early (on idle)
// means it's ready to slide in the moment + is tapped.
let editor: Promise<typeof import('./ReceiptEditor.svelte')> | null = null;
export const loadEditor = () => (editor ??= retryable(import('./ReceiptEditor.svelte'), () => (editor = null)));

// The More tab (catalogue, price history, backup) is one lazy chunk, preloaded on idle the same way.
let more: Promise<typeof import('./More.svelte')> | null = null;
export const loadMore = () => (more ??= retryable(import('./More.svelte'), () => (more = null)));

// A failed load (offline right after an update) is forgotten, so the next attempt fetches again.
function retryable<T>(p: Promise<T>, forget: () => void): Promise<T> {
  return p.catch((e) => {
    forget();
    throw e;
  });
}
