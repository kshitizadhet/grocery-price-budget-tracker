// The receipt editor is the heaviest screen, so it isn't in the app shell. Loading it once early (on idle)
// means it's ready to slide in the moment + is tapped.
let editor: Promise<typeof import('./ReceiptEditor.svelte')> | null = null;
export const loadEditor = () => (editor ??= import('./ReceiptEditor.svelte'));

// The More tab (catalogue, price history, backup) is one lazy chunk, preloaded on idle the same way.
let more: Promise<typeof import('./More.svelte')> | null = null;
export const loadMore = () => (more ??= import('./More.svelte'));
