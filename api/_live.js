// api/_live.js — the /api/stock answer for the product pages and the sitemap (1 Dec 2026), from the SAME handler the home
// page calls (api/stock.js), invoked in-process: one source for price, stock and availability. Never throws.
// No import.meta (Vercel compiles api/*.js to CommonJS).
import stockHandler from './stock.js';

/** body of GET /api/stock?bc=<barcodes> (null when the handler did not answer). */
export async function liveStock(barcodes, handler = stockHandler) {
  let body = null;
  const res = {
    statusCode: 200,
    setHeader() {},
    status(c) { this.statusCode = c; return this; },
    json(b) { body = b; return this; },
  };
  try { await handler({ method: 'GET', query: { bc: barcodes.join(',') } }, res); } catch (e) { return null; }
  return body && typeof body === 'object' ? body : null;
}
