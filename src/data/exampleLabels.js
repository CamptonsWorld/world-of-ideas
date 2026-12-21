// Whether demo (is_seed) content shows its "Example" chips and notes.
//
// Off for now (Campton, 2026-12-21): the demo data is sized like a small,
// young community, so the site reads without the labels. The demo rows are
// still is_seed in the database and supabase/remove_seed.sql still removes
// them. Set this back to true to show every Example label again.
export const SHOW_EXAMPLE_LABELS = false;
