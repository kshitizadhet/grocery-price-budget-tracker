// The receipt editor is the heaviest screen, so it isn't in the app shell. Loading it once early (on idle)
// means it's ready to slide in the moment + is tapped.
let editor: Promise<typeof import('./ReceiptEditor.svelte')> | null = null;
export const loadEditor = () => (editor ??= import('./ReceiptEditor.svelte'));

let backup: Promise<typeof import('./Backup.svelte')> | null = null;
export const loadBackup = () => (backup ??= import('./Backup.svelte'));
