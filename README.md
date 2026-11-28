# Account Books

A calm personal account book for recording **money in** and **money out**: as easy as writing in a notebook, and as trustworthy as a bank statement.

Once an entry is saved it stays in the book's history for good. You fix mistakes with a linked **correction**: a reversal that cancels the wrong entry exactly, plus an optional replacement with the right values. The original never disappears.

## Features

- **Multiple books.** Each book has its own title, currency, colour, opening balance, entries and running balance.
- **Fast entry.** Pick Money In or Money Out, type the amount, then Save. Details are optional, and the date defaults to now but can be backdated.
- **Live balance.** The balance updates as soon as the save is confirmed, and every history row shows the balance after that entry.
- **History.** Entries are grouped by month and day. You can search details (or `#12` for an entry number), filter by direction or date range, and load more as you scroll.
- **Period summary.** Shows money in, money out and net change for a chosen month or for the whole book, alongside the opening and current balance.
- **Corrections.** Reversal and replacement entries are linked both ways and carry an optional reason. A reversal can't itself be corrected, and an entry can only be reversed once.
- **Archive, never delete.** Archived books keep their full history and can be restored.
- **Audit trail.** Every book's activity log records creation, renames, setting changes, entries, corrections, archives and restores.
- **Export and backup.** You can export a CSV statement per book, download a full JSON backup, and restore by merging a backup in without overwriting anything.
- **Installable PWA.** Works offline. Light and dark themes follow the system setting. Mobile-first, keyboard-accessible, and respects reduced-motion settings.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # ledger unit tests (Vitest)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Requires Node 20+.

## Stack and why

| Piece | Choice | Why |
| --- | --- | --- |
| UI | React 19 + TypeScript + Vite | Component-based, fast, no server needed |
| Database | SQLite (sql.js / WebAssembly) | A real relational DB with constraints and triggers that enforce immutability *inside the database*, not just in the UI |
| Persistence | IndexedDB | The SQLite file is stored in the browser and survives restarts |
| Offline | vite-plugin-pwa | Installable, works without a network |
| Tests | Vitest | Runs the same ledger and database code in Node |

The ledger rules live in `src/ledger/` and have no dependency on the UI. Migrations live in `src/db/schema.ts`.

## How the data is protected

Enforced by **database triggers and constraints** (see `src/db/schema.ts`):

- `UPDATE` and `DELETE` on posted transactions are rejected, and so are changes to audit events.
- Books cannot be deleted, and their id and creation time cannot change.
- A book's currency is locked once it has entries.
- An archived book rejects new entries.
- A reversal must exactly mirror a non-reversal entry in the same book, and each entry can be reversed at most once.
- Amounts must be positive integers, and directions must be `IN` or `OUT`.

Enforced by the **ledger service** (`src/ledger/ledger.ts`):

- **Integer money only.** Amounts are stored in minor units (paisa for PKR), so PKR 5,000.50 is stored as `500050`. Parsing and formatting work on strings, and floating-point arithmetic is never used for money.
- **Atomic, durable writes.** Each change runs in one SQLite transaction and only reports success after the database file has been written to IndexedDB. If that write fails, memory is rolled back to the last saved copy and the form keeps your input.
- **No duplicates.** Each entry carries an idempotency key, so a double tap or a retry posts once.
- **Deterministic order.** Entries are sorted by opening entries first, then transaction date, then recorded-on time, then entry number. Backdated entries slot into place and the running balances after them are recalculated, while each entry keeps its true "recorded on" time.
- **One tab at a time.** Only one browser tab can open the books at once (Web Locks), so two tabs can't overwrite each other's saves.

## Where your data lives

**Local only.** Everything is stored in this browser on this device, and nothing is sent to any server or third party. Fonts are bundled with the app and there are no analytics.

In-app, records can't be edited or erased. They would still be lost if the browser's site data is cleared or the device is lost. So:

- Use **Backup & export → Download backup** regularly. It is a complete JSON copy of every book, entry, correction link and audit event, enough to restore everything on another device. The home screen reminds you if you haven't backed up in 14 days.
- **Restore** merges a backup in. It adds what's missing and never removes or changes existing records. If the file disagrees with a record already on the device (same ID, different content), the whole restore is cancelled.
- A **CSV** export is a readable statement, not a backup.
- Use "Ask browser to keep data" on the Backup screen to request persistent storage.

## Limitations and next steps

- **No sync.** Books don't sync between devices. Moving them requires a backup and restore. Real multi-device use would need a server-backed database (for example PostgreSQL) with authentication and the same immutability rules enforced server-side.
- **Not tamper-proof.** Someone with direct access to the browser's storage could still replace the database file. A future hash chain over entries would make tampering detectable.
- **Positive opening balances only.** A book can't start below zero; it can still go negative later.
- **No PDF statement yet.**
