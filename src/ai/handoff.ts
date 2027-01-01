// The file picked from the Add sheet (app shell) waits here for the receipt editor (lazy chunk) to read it.
// shortcut: in-memory, so a reload mid-scan opens an empty editor; fine for a single-user app.
export const handoff: { file: File | null } = { file: null };
