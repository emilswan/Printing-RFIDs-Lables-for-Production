# Printing RFIDs — Finished Goods Pallet Labels

Dashboard for printing finished goods pallet labels via the Centrak API.
Enter the pallet number, lot, and expiry, review the label preview, then print.

The pallet number is both the number rendered on the label and the number of
labels that print (it's written into the label's `^PQ` print quantity).

## Features

- **Sandbox / Production toggle** in the header — every print goes to the
  selected environment. Defaults to Sandbox; the choice persists per browser.
- **Review step with label preview** — a mock of the label plus a
  "×N labels" quantity flag; nothing prints without confirmation.
- **Recent prints panel** — last 10 jobs (stored in `localStorage`) with
  one-tap reprint (reprints into the *currently selected* environment).
- **Auto-increment workflow** — after a print, lot/expiry stay filled and the
  pallet number bumps to +1 for sequential runs.
- **Status badge** — shows whether the selected environment is configured,
  in test mode, or unreachable.

## Structure

| File | Purpose |
| --- | --- |
| `index.html` | The whole page — form, styling, and logic. No build step. |
| `api/print.js` | Vercel serverless function that validates input and forwards it to the Centrak endpoint for the chosen environment. |
| `dev-server.js` | Local dev server (`node dev-server.js`) that mimics Vercel. |
| `.env.example` | Environment variables to set locally and in Vercel. |

The browser never talks to the Centrak API directly. It posts to `/api/print`,
which forwards the request server-side — so bearer tokens are never exposed
and CORS is a non-issue.

## API contract

`POST /api/print` takes `{ env, pallet, lot, exp, printerId? }` where `env` is
`"sandbox"` or `"production"` (anything else falls back to sandbox). It forwards
to that environment's `print_pallet_labels` endpoint with
`Authorization: Bearer <key>`:

```json
{
  "pallet": 12,
  "lot": "L240815A",
  "exp": "08/2027",
  "printer_id": 3
}
```

- `pallet` — integer 1–999; the label number and the print quantity.
- `lot` — ≤ 50 characters, rendered verbatim.
- `exp` — ≤ 20 characters, rendered verbatim.
- `printer_id` — optional; omitted unless a Printer ID is entered on the page.
  When omitted, the printer configured for the Finished Goods process is used.

Success response: `{ "status": "Label sent to printer." }` — surfaced on the
page as the confirmation message.

`GET /api/print` returns `{ "sandbox": bool, "production": bool }` — whether
each environment has a URL configured. Powers the header status badge.

## Deploy to Vercel

```bash
npm i -g vercel   # once
vercel            # preview deploy
vercel --prod     # production
```

Or push the folder to GitHub and import the repo at vercel.com. No framework preset
or build command is needed — Vercel serves `index.html` and picks up `api/print.js`
automatically.

## Local development

```bash
node dev-server.js   # serves the page and /api/print on localhost:3000 (PORT to override)
```

`vercel dev` also works if the Vercel CLI is installed.

## Configuration

Set these in Vercel → Project → Settings → Environment Variables (and in
`.env.local` for local dev), then redeploy:

| Variable | Purpose |
| --- | --- |
| `RFID_API_URL_SANDBOX` | Sandbox endpoint, e.g. `https://centrak-sandbox.centralpharma.com/api/finished_goods/print_pallet_labels` |
| `RFID_API_KEY_SANDBOX` | Sandbox bearer token |
| `RFID_API_URL_PRODUCTION` | Production endpoint |
| `RFID_API_KEY_PRODUCTION` | Production bearer token |

Any environment left unconfigured returns a mock success (labelled as such) so
the UI can be tested end to end. The legacy `RFID_API_URL` / `RFID_API_KEY`
variables still work as a fallback for sandbox.

## Validation

Enforced in the browser and again in the serverless function:

- Pallet must be a whole number from 1 to 999.
- Lot must be non-empty, at most 50 characters.
- Expiry must be non-empty, at most 20 characters.
- Printer ID, if provided, must be a whole number.
