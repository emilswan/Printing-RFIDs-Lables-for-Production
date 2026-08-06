// Vercel serverless function: GET/POST /api/print
//
// POST receives { env, pallet, lot, exp, printerId? } from the page, validates
// it against the Centrak contract, and forwards it to the finished goods pallet
// label endpoint for the chosen environment (sandbox or production).
// Credentials stay on the server — set them as Vercel environment variables
// (see .env.example), never in index.html.
//
// GET returns which environments are configured, for the page's status badge.
//
// Upstream contract (POST <url>):
//   pallet     integer, 1–999  — number rendered on the label AND the print quantity (^PQ)
//   lot        string, ≤ 50 chars — rendered verbatim
//   exp        string, ≤ 20 chars — rendered verbatim
//   printer_id integer or null — optional; omitted → Finished Goods process printer
// Success response: { "status": "Label sent to printer." }

const PALLET_MIN = 1;
const PALLET_MAX = 999;
const LOT_MAX_LENGTH = 50;
const EXP_MAX_LENGTH = 20;

function getEnvironments() {
  return {
    sandbox: {
      url: process.env.RFID_API_URL_SANDBOX || process.env.RFID_API_URL || '',
      key: process.env.RFID_API_KEY_SANDBOX || process.env.RFID_API_KEY || '',
    },
    production: {
      url: process.env.RFID_API_URL_PRODUCTION || '',
      key: process.env.RFID_API_KEY_PRODUCTION || '',
    },
  };
}

export default async function handler(req, res) {
  const environments = getEnvironments();

  // GET → health/mode check for the page's status badge.
  if (req.method === 'GET') {
    return res.status(200).json({
      sandbox: Boolean(environments.sandbox.url),
      production: Boolean(environments.production.url),
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { env, pallet, lot, exp, printerId } = req.body ?? {};

  // Default to sandbox — production must be an explicit choice.
  const envName = env === 'production' ? 'production' : 'sandbox';
  const target = environments[envName];

  const palletNumber = Number(pallet);
  if (!Number.isInteger(palletNumber) || palletNumber < PALLET_MIN || palletNumber > PALLET_MAX) {
    return res.status(400).json({
      error: `Pallet must be a whole number between ${PALLET_MIN} and ${PALLET_MAX}.`,
    });
  }

  if (typeof lot !== 'string' || lot.trim() === '') {
    return res.status(400).json({ error: 'A lot number is required.' });
  }
  const lotValue = lot.trim();
  if (lotValue.length > LOT_MAX_LENGTH) {
    return res.status(400).json({ error: `Lot must be ${LOT_MAX_LENGTH} characters or fewer.` });
  }

  if (typeof exp !== 'string' || exp.trim() === '') {
    return res.status(400).json({ error: 'An expiry value is required.' });
  }
  const expValue = exp.trim();
  if (expValue.length > EXP_MAX_LENGTH) {
    return res.status(400).json({ error: `Expiry must be ${EXP_MAX_LENGTH} characters or fewer.` });
  }

  let printerIdValue = null;
  if (printerId !== undefined && printerId !== null && printerId !== '') {
    printerIdValue = Number(printerId);
    if (!Number.isInteger(printerIdValue) || printerIdValue < 0) {
      return res.status(400).json({ error: 'Printer ID must be a whole number.' });
    }
  }

  // Until the environment is wired up, echo back a success so the UI is testable.
  if (!target.url) {
    return res.status(200).json({
      message: `${envName === 'production' ? 'Production' : 'Sandbox'} is not configured yet — would have printed ${palletNumber} label(s) for pallet ${palletNumber}, lot ${lotValue}, exp ${expValue}.`,
    });
  }

  const payload = {
    pallet: palletNumber,
    lot: lotValue,
    exp: expValue,
    ...(printerIdValue !== null ? { printer_id: printerIdValue } : {}),
  };

  try {
    const upstream = await fetch(target.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(target.key ? { Authorization: `Bearer ${target.key}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    const text = await upstream.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { message: text };
    }

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: body.error || body.message || body.detail || `Print API returned HTTP ${upstream.status}.`,
      });
    }

    return res.status(200).json({
      message: body.status || `Sent ${palletNumber} label(s) for pallet ${palletNumber} to the printer.`,
      data: body,
    });
  } catch (error) {
    console.error(`Print request to ${envName} failed:`, error);
    return res.status(502).json({ error: `Could not reach the ${envName} print service.` });
  }
}
