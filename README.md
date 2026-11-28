<div align="center">

<img src="docs/logo.svg" width="72" height="72" alt="Account Books logo" />

# Account Books

**A calm, permanent account book for money in and money out.**<br/>
As easy as writing in a notebook. As trustworthy as a bank statement.

<br/>

![React](https://img.shields.io/badge/React_19-1f3a33?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-1f3a33?style=flat-square&logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite_(WASM)-1f3a33?style=flat-square&logo=sqlite&logoColor=white)
![PWA](https://img.shields.io/badge/Offline_PWA-1f3a33?style=flat-square&logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Tested_with_Vitest-1f3a33?style=flat-square&logo=vitest&logoColor=white)

<br/>

### [**▶ Open the app**](https://hasnain7abbas.github.io/account-books/)

<sub>Works in any modern browser, no sign-up needed. Tap <b>Install app</b> at the top of the app to put it on your home screen.</sub>

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/book-dark.png" />
  <img src="docs/screenshots/book-light.png" alt="A book in Account Books: balance, the Money In / Money Out entry form, the monthly summary and the transaction history" />
</picture>

<br/>

## The idea

Most budgeting apps let you quietly edit or delete the past. Account Books doesn't.

Once an entry is saved, **it stays in the book's history for good**. If you make a mistake, you correct it with a linked entry, the same way a bank does, and the original is still there to see. Every balance can be traced back, entry by entry, to where it came from.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>✍️ Effortless</h3>
      Pick <b>Money In</b> or <b>Money Out</b>, type the amount and save. Details are optional, and the date defaults to now.
    </td>
    <td width="33%" valign="top">
      <h3>🔒 Permanent</h3>
      Saved entries can't be edited or deleted. The database itself refuses, not just the buttons.
    </td>
    <td width="33%" valign="top">
      <h3>🧾 Transparent</h3>
      Every row shows the balance after it, plus when it happened and when it was actually recorded.
    </td>
  </tr>
</table>

## A closer look

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/phone-entry.png" alt="Recording money out" /><br/><sub><b>Record in seconds</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-history.png" alt="Transaction history with running balances" /><br/><sub><b>Running balances</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-detail.png" alt="Entry details with linked correction" /><br/><sub><b>Linked corrections</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-correct.png" alt="Correcting an entry" /><br/><sub><b>Fix without erasing</b></sub></td>
  </tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png" />
  <img src="docs/screenshots/home-light.png" alt="My Books: every book with its own balance, and a combined total" />
</picture>

## Features

- **📚 Separate books.** Personal Expenses, Salary, University, Savings: each book has its own balance, history, currency and colour.
- **⚡ Fast entry.** The amount field comes first, with a number pad on phones and thousands separators as you type.
- **🕰️ Backdating.** Record something from last week and it slots into the right place, with every later balance recalculated.
- **🔁 Corrections.** A reversal cancels the mistake exactly, and an optional replacement records the right values. All three stay linked.
- **🔎 Search and filters.** Search by details or by entry number (`#12`), filter by money in or out, or pick a date range.
- **📅 Monthly summary.** Money in, money out and net change for any month or for the whole book.
- **🗄️ Archive, never delete.** Archived books keep their full history and can be restored at any time.
- **📜 Activity log.** Every book records when it was created, renamed, archived or corrected.
- **💾 Backup and export.** CSV statements for spreadsheets, and a full backup that can rebuild everything on another device.
- **🌗 Light and dark.** Follows your system theme. Works on phones first, scales up to desktop, and is usable with the keyboard alone.
- **📴 Offline and private.** Installable as an app, with no account, no server and no tracking.

## How a correction works

You typed **PKR 5,000** for the pharmacy, but it was **PKR 500**. Nothing is overwritten. Instead:

```mermaid
flowchart LR
    A["#12 · Pharmacy<br/>Money Out 5,000<br/><i>original, kept</i>"] -->|reversed by| B["#16 · Reversal of #12<br/>Money In 5,000<br/><i>cancels it exactly</i>"]
    A -->|replaced by| C["#17 · Pharmacy<br/>Money Out 500<br/><i>the right value</i>"]
```

The net effect is Money Out PKR 500, and the history still shows what happened and why. An entry can only be reversed once, and a reversal can't itself be edited.

## Get started

**Just want to use it?** Open **https://hasnain7abbas.github.io/account-books/**. There's nothing to install, and your books stay on your own device.

### Install it like an app

There's no `.apk` or `.exe` to download. Account Books installs straight from the browser, gets its own icon and opens full-screen. It works offline and updates itself.

| Device | How to install |
| --- | --- |
| **Android** (Chrome, Edge, Samsung Internet) | Tap **Install app** at the top of the app, then **Install**. Or use the browser menu ⋮ → *Install app*. |
| **iPhone / iPad** | Open the link in **Safari** → **Share** → **Add to Home Screen** → **Add**. |
| **Windows / Mac / Linux** (Chrome or Edge) | Click **Install app** at the top of the app, or the install icon in the address bar. In Safari on a Mac, use *File → Add to Dock*. |

> [!NOTE]
> Your books stay saved on the device through restarts and updates. They are lost if you clear the browser's data for the site or uninstall the browser, so use **Backup & export** now and then. On iPhone, the Home Screen app keeps its own books, separate from Safari, so install it first and then start recording.

**Want to run or change the code?** You'll need **Node.js 20+**.

```bash
git clone https://github.com/hasnain7abbas/account-books.git
cd account-books
npm install
npm run dev
```

Then open **http://localhost:5173**.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app with hot reload |
| `npm test` | Run the ledger test suite |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Serve the production build locally |

> **Try it with sample data.** Run the dev server on a spare port, for example `npm run dev -- --port 5174`, and open `http://localhost:5174/?demo`. It loads five example books into that port's own storage, separate from your real books.

## Your data

> [!IMPORTANT]
> Account Books is **local-first**. Your books live **only on this device**, inside your browser. Nothing is sent to a server, an analytics service or any third party. Even the fonts are bundled with the app.

In-app, records can't be edited or erased. They can still be lost if the browser's site data is cleared or the device is lost. That's why backups matter:

| | What it is | Use it for |
| --- | --- | --- |
| **Full backup** (`.json`) | Every book, entry, correction link and activity record | Restoring everything on a new device |
| **CSV statement** | A readable spreadsheet of one book | Sharing, printing, your own analysis |

Restoring a backup **only ever adds what's missing**. It never removes or changes anything already on the device, and if the file conflicts with your records, nothing is changed at all. The home screen reminds you if you haven't backed up in two weeks.

<details>
<summary><b>How "permanent" is enforced</b></summary>

<br/>

Protection is built into the database itself (`src/db/schema.ts`), not just the interface:

- **Transactions and audit events.** Triggers reject every `UPDATE` and `DELETE`.
- **Books.** They can't be deleted, only archived, and their id and creation time can't change.
- **Currency.** A book's currency is locked once it has entries, so past amounts never change meaning.
- **Archived books.** They reject new entries until restored.
- **Reversals.** A reversal must mirror its original exactly (same book, same amount, opposite direction), and a unique index allows only one reversal per entry.

The ledger service (`src/ledger/ledger.ts`) adds:

- **Whole numbers only.** Money is stored in the smallest unit, so PKR 5,000.50 is stored as `500050` paisa. Floating-point arithmetic is never used for amounts.
- **Atomic, durable saves.** Each change runs in a single SQLite transaction and only counts as saved once it's written to storage. If that write fails, the change is rolled back and your form keeps what you typed.
- **No double posting.** An idempotency key on every entry means a double tap or a retry records it once.
- **Deterministic order.** Entries are sorted by transaction date, then recorded-on time, then entry number. Opening balances always sit at the start of the book.
- **One tab at a time.** A Web Lock stops two tabs from overwriting each other's saves.

</details>

<details>
<summary><b>Tech stack and project layout</b></summary>

<br/>

| Layer | Choice | Why |
| --- | --- | --- |
| UI | React 19, TypeScript, Vite | Fast, component-based, no server required |
| Database | SQLite via sql.js (WebAssembly) | Real constraints and triggers that enforce immutability |
| Storage | IndexedDB | Keeps the database file between visits |
| Offline | vite-plugin-pwa | Installable, works without a connection |
| Tests | Vitest | Runs the real ledger and database in Node |

```text
src/
├── db/          schema & migrations, storage, transactional store
├── ledger/      business rules, money maths, CSV & backup (+ tests)
├── screens/     My Books, Book, Entry details, Correction, Settings, Backup
├── components/  amounts, sheets, inputs, direction picker
├── app/         routing, formatting, app context
└── dev/         sample data for demos and screenshots
```

The ledger has no dependency on the UI, so its rules are tested directly: balances, reversals, immutability, backdating, duplicates, failed saves, archiving and backup round-trips.

</details>

## Roadmap

- [ ] PDF statements
- [ ] Optional sync across devices, with server-side immutability and sign-in
- [ ] Hash-chained entries, to make tampering with stored records detectable
- [ ] Books that start with a negative balance

<br/>

<div align="center">
<sub>Made for keeping honest books.</sub>
</div>
