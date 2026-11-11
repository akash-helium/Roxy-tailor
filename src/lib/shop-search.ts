/** Shop search: order number, customer name, and mobile — ranked, not substring-scrambled. */

function compactCode(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]/g, '');
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, '');
}

/** OR-200, or200, 200, CL-200 → 200. OR-1200 → 1200. */
export function ticketNumber(value: string) {
  const compact = compactCode(value);
  const match = compact.match(/^(?:or|cl)?(\d{1,6})$/);
  if (!match) return null;
  return Number.parseInt(match[1] ?? '', 10);
}

function phoneKey(value: string) {
  const digits = digitsOnly(value);
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export type ShopSearchTarget = {
  orderCode?: string;
  name?: string;
  phone?: string;
  pieceCodes?: string[];
};

function scoreToken(target: ShopSearchTarget, token: string): number | null {
  const compact = compactCode(token);
  if (!compact) return 0;
  const digits = digitsOnly(token);
  const queryId = ticketNumber(token);
  const isPureNumeric = digits.length > 0 && digits === compact;
  const hits: number[] = [];

  if (queryId != null) {
    if (ticketNumber(target.orderCode ?? '') === queryId) hits.push(1);
    for (const code of target.pieceCodes ?? []) {
      if (ticketNumber(code) === queryId) hits.push(3);
    }
  }

  if (!isPureNumeric) {
    const name = (target.name ?? '').trim().toLowerCase();
    const q = token.trim().toLowerCase();
    if (name) {
      if (name === q) hits.push(10);
      else if (name.startsWith(q)) hits.push(12);
      else if (name.split(/\s+/).some((word) => word.startsWith(q))) hits.push(14);
      else if (name.includes(q)) hits.push(18);
    }
  }

  // 1–3 digits are order ids. 4+ can also be a mobile prefix / last digits.
  if (digits.length >= 4) {
    const phone = phoneKey(target.phone ?? '');
    if (phone) {
      if (phone === digits || phone === digits.slice(-10)) hits.push(20);
      else if (phone.endsWith(digits)) hits.push(22);
      else if (phone.startsWith(digits)) hits.push(24);
      else if (digits.length >= 5 && phone.includes(digits)) hits.push(28);
    }
  }

  if (hits.length === 0) return null;
  return Math.min(...hits);
}

/** Lower is a better match. `null` means no match. Empty search scores `0`. */
export function shopSearchScore(target: ShopSearchTarget, search: string): number | null {
  const raw = search.trim();
  if (!raw) return 0;
  const tokens = raw.split(/\s+/).filter(Boolean);
  let total = 0;
  for (const token of tokens) {
    const part = scoreToken(target, token);
    if (part == null) return null;
    total += part;
  }
  return total;
}
