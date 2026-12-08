import { APP_NAME } from './app-config';
import { isSupabaseConfigured, supabase } from './supabase';
import { customerBillItemLabel, groupClothsForCustomerBill, summarizeCustomerOrder } from './customer-order';
import { formatCalendarDate } from './utils';
import type { Cloth } from '../types';

export type WhatsAppSendStatus = 'sent' | 'skipped' | 'unconfigured' | 'failed';

export type WhatsAppSendResult = {
  ok: boolean;
  status: WhatsAppSendStatus;
  message: string;
};

export type WhatsAppKind = 'created' | 'ready';

/** Indian shop numbers: 10 digits, or 91 / +91 prefix. Empty is allowed. */
export function toWhatsAppNumber(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0') && /^0[6-9]/.test(digits)) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^91[6-9]/.test(digits)) {
    return digits;
  }
  return null;
}

export function customerTelHref(raw: string) {
  const wa = toWhatsAppNumber(raw);
  if (wa) return `tel:+${wa}`;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `tel:+${digits}`;
}

export function dialCustomerPhone(raw: string) {
  const href = customerTelHref(raw);
  if (!href) return false;
  if (window.tailorDesktop?.openExternal) {
    void window.tailorDesktop.openExternal(href);
    return true;
  }
  window.location.assign(href);
  return true;
}

export function normalizeCustomerPhone(raw: string): { ok: true; phone: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, phone: '' };
  if (!toWhatsAppNumber(trimmed)) {
    return {
      ok: false,
      error: 'Enter a valid 10-digit mobile number, or leave it empty if the customer has no number.',
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return { ok: true, phone: digits.slice(2) };
  if (digits.length === 11 && digits.startsWith('0')) return { ok: true, phone: digits.slice(1) };
  return { ok: true, phone: digits.slice(-10) };
}

export function buildOrderConfirmationMessage(cloths: Cloth[]) {
  const first = cloths[0];
  const summary = summarizeCustomerOrder(cloths);
  const orderNumber = summary.orderCode || summary.codes[0] || '—';
  const name = first?.customerName?.trim() || 'Customer';
  const items = groupClothsForCustomerBill(cloths).map(customerBillItemLabel).join(', ');
  const pieceLabel = cloths.length === 1 ? '1 piece' : `${cloths.length} pieces`;

  return [
    `Hello ${name},`,
    '',
    `Your order is confirmed at ${APP_NAME}.`,
    '',
    `Order number: ${orderNumber}`,
    `Items (${pieceLabel}): ${items}`,
    first?.givenDate ? `Order date: ${formatCalendarDate(first.givenDate)}` : null,
    first?.deliveryDate ? `Delivery date: ${formatCalendarDate(first.deliveryDate)}` : null,
    '',
    'We will message you when it is ready. Thank you!',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function openWhatsAppPlaceholder() {
  if (window.tailorDesktop) return null;
  try {
    return window.open('about:blank', '_blank');
  } catch {
    return null;
  }
}

function whatsappChatUrl(phone: string, text: string) {
  const number = toWhatsAppNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export function openWhatsAppMessage(phone: string, text: string, popup?: Window | null) {
  const url = whatsappChatUrl(phone, text);
  if (!url) {
    popup?.close();
    return false;
  }

  if (window.tailorDesktop?.openExternal) {
    popup?.close();
    void window.tailorDesktop.openExternal(url);
    return true;
  }

  if (popup && !popup.closed) {
    popup.location.href = url;
    return true;
  }

  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (opened) return true;

  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

export function sendOrderConfirmationWhatsApp(
  cloths: Cloth[],
  phone: string,
  popup?: Window | null,
) {
  if (cloths.length === 0) {
    popup?.close();
    return false;
  }
  return openWhatsAppMessage(phone, buildOrderConfirmationMessage(cloths), popup);
}

function asSendResult(value: unknown): WhatsAppSendResult | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as { ok?: unknown; status?: unknown; message?: unknown };
  const status = record.status;
  if (status !== 'sent' && status !== 'skipped' && status !== 'unconfigured' && status !== 'failed') {
    return null;
  }
  return {
    ok: record.ok === true,
    status,
    message: typeof record.message === 'string' ? record.message : 'WhatsApp message could not be sent',
  };
}

/**
 * Sends the "order created" or "order ready" template through the send-whatsapp
 * Supabase function (Meta WhatsApp Cloud API). Sent once per order and kind unless `force`.
 */
async function sendOrderWhatsAppUnsafe(
  kind: WhatsAppKind,
  cloths: Cloth[],
  options: { force?: boolean } = {},
): Promise<WhatsAppSendResult> {
  const first = cloths[0];
  if (!first) return { ok: false, status: 'skipped', message: 'No order to send' };

  const summary = summarizeCustomerOrder(cloths);
  const phone = toWhatsAppNumber(summary.customerPhone);
  if (!phone) return { ok: false, status: 'skipped', message: 'No WhatsApp number on this order' };
  if (!isSupabaseConfigured) {
    return { ok: false, status: 'unconfigured', message: 'WhatsApp needs the cloud connection' };
  }

  const body = {
    kind,
    phone,
    name: summary.customerName?.trim() || 'Customer',
    orderNumber: summary.orderCode || summary.codes[0] || '',
    items: groupClothsForCustomerBill(cloths).map(customerBillItemLabel).join(', '),
    deliveryDate: summary.deliveryDate ? formatCalendarDate(summary.deliveryDate) : 'to be confirmed',
    advance: Math.round(summary.totalAdvance + summary.totalPart),
    pending: Math.round(summary.totalPending),
    force: options.force === true,
  };

  try {
    const { data, error } = await supabase.functions.invoke('send-whatsapp', { body });
    const parsed = asSendResult(data);
    if (parsed) return parsed;
    // Non-2xx replies carry the JSON body on error.context.
    const context = (error as { context?: Response } | null)?.context;
    const fromBody = context ? asSendResult(await context.json().catch(() => null)) : null;
    if (fromBody) return fromBody;
    return { ok: false, status: 'failed', message: error?.message || 'WhatsApp message could not be sent' };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      message: err instanceof Error ? err.message : 'WhatsApp message could not be sent',
    };
  }
}

export async function sendOrderWhatsApp(
  kind: WhatsAppKind,
  cloths: Cloth[],
  options: { force?: boolean } = {},
): Promise<WhatsAppSendResult> {
  try {
    return await sendOrderWhatsAppUnsafe(kind, cloths, options);
  } catch (err) {
    console.error('[whatsapp] send failed before request', err);
    return {
      ok: false,
      status: 'failed',
      message: err instanceof Error ? err.message : 'WhatsApp message could not be prepared',
    };
  }
}

/** Short toast text for a send result, or null when nothing should be shown. */
export function whatsappResultToast(result: WhatsAppSendResult): string | null {
  if (result.status === 'sent') return result.message;
  if (result.status === 'skipped') {
    // No number on the order is normal; an already-sent skip is worth saying out loud.
    return /already sent/i.test(result.message) ? 'WhatsApp message was already sent for this order' : null;
  }
  return `WhatsApp not sent: ${result.message}`;
}
