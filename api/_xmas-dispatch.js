// api/_xmas-dispatch.js — server-side twin of the KL-XMAS-DISPATCH block in js/christmas.js (22 Dec 2026).
// 25 and 28 Dec 2026 are bank holidays: orders placed on London days 24-28 Dec ship from Tue 29 Dec.
// Pure date rule, no I/O, no import.meta. Off by itself from 29 Dec.
export const XD_FROM = '2026-12-24';
export const XD_TO = '2026-12-28';
export const XD_SHORT = 'Orders placed over Christmas ship from Tuesday 29 December';
export function londonDay(now) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now || new Date());
}
export function xdActive(now) { const d = londonDay(now); return d >= XD_FROM && d <= XD_TO; }
