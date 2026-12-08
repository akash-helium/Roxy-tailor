// Sends order WhatsApp messages through the Meta WhatsApp Cloud API (approved templates).
// Secrets: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_CREATED, WHATSAPP_TEMPLATE_READY,
// WHATSAPP_TEMPLATE_LANG (optional: WHATSAPP_GRAPH_VERSION). SUPABASE_URL / keys are injected by Supabase.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Kind = 'created' | 'ready';

type Payload = {
  kind?: Kind;
  phone?: string;
  name?: string;
  orderNumber?: string;
  items?: string;
  deliveryDate?: string;
  advance?: string | number;
  pending?: string | number;
  force?: boolean;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function env(name: string) {
  return String(Deno.env.get(name) ?? '').trim();
}

function clean(value: unknown, max = 60) {
  const text = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return (text || '-').slice(0, max);
}

/** Only logged-in shop users may trigger messages (the anon key alone is rejected). */
async function isShopUser(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  const supabaseUrl = env('SUPABASE_URL');
  const apikey = req.headers.get('apikey') ?? env('SUPABASE_ANON_KEY');
  if (!auth || !supabaseUrl) return false;
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: auth, apikey },
  });
  return res.ok;
}

/**
 * True when `to` is the customer phone of a saved cloth (customer_phone column, or measurement_checks.customerPhone on older orders). Order codes (OR-xxx) are derived in the app
 * and often not stored, so the phone on a real saved order is the check.
 */
async function orderMatchesPhone(_orderNumber: string, to: string): Promise<boolean | string> {
  const base = env('SUPABASE_URL');
  if (!base || !env('SUPABASE_SERVICE_ROLE_KEY')) return 'no service key';
  const last10 = to.slice(-10);
  if (!/^\d{10}$/.test(last10)) return false;
  // Digits separated by % so stored spaces or dashes still match.
  const pattern = encodeURIComponent(`%${last10.split('').join('%')}%`);
  const res = await fetch(
    `${base}/rest/v1/cloths?select=id&or=(customer_phone.ilike.${pattern},measurement_checks->>customerPhone.ilike.${pattern})&limit=1`,
    { headers: restHeaders() },
  ).catch(() => null);
  if (!res || !res.ok) return 'lookup failed';
  const rows = (await res.json().catch(() => [])) as unknown[];
  return rows.length > 0 ? true : 'phone not found';
}

function restHeaders(extra: Record<string, string> = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extra };
}

/** One message per order and kind. 'nodb' means the log table is missing, so we send anyway. */
async function claim(orderNumber: string, kind: Kind): Promise<'claimed' | 'duplicate' | 'nodb'> {
  const base = env('SUPABASE_URL');
  if (!base || !env('SUPABASE_SERVICE_ROLE_KEY')) return 'nodb';
  const res = await fetch(`${base}/rest/v1/whatsapp_log`, {
    method: 'POST',
    headers: restHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify({ order_code: orderNumber, kind }),
  });
  if (res.status === 201) return 'claimed';
  if (res.status === 409) return 'duplicate';
  return 'nodb';
}

async function release(orderNumber: string, kind: Kind) {
  const base = env('SUPABASE_URL');
  if (!base || !env('SUPABASE_SERVICE_ROLE_KEY')) return;
  await fetch(
    `${base}/rest/v1/whatsapp_log?order_code=eq.${encodeURIComponent(orderNumber)}&kind=eq.${kind}`,
    { method: 'DELETE', headers: restHeaders() },
  ).catch(() => {});
}

async function recordForced(orderNumber: string, kind: Kind) {
  const base = env('SUPABASE_URL');
  if (!base || !env('SUPABASE_SERVICE_ROLE_KEY')) return;
  await fetch(`${base}/rest/v1/whatsapp_log`, {
    method: 'POST',
    headers: restHeaders({ Prefer: 'resolution=ignore-duplicates,return=minimal' }),
    body: JSON.stringify({ order_code: orderNumber, kind }),
  }).catch(() => {});
}

function templateFor(kind: Kind, payload: Payload) {
  if (kind === 'created') {
    return {
      name: env('WHATSAPP_TEMPLATE_CREATED') || 'order_created',
      params: [
        clean(payload.name),
        clean(payload.orderNumber, 24),
        clean(payload.items, 120),
        clean(payload.deliveryDate, 30),
        clean(payload.advance, 12),
        clean(payload.pending, 12),
      ],
    };
  }
  return {
    name: env('WHATSAPP_TEMPLATE_READY') || 'order_ready',
    params: [clean(payload.name), clean(payload.orderNumber, 24), clean(payload.pending, 12)],
  };
}

async function sendTemplate(to: string, kind: Kind, payload: Payload): Promise<string> {
  const token = env('WHATSAPP_TOKEN') || env('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID');
  const version = env('WHATSAPP_GRAPH_VERSION') || 'v21.0';
  const template = templateFor(kind, payload);

  const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: template.name,
        language: { code: env('WHATSAPP_TEMPLATE_LANG') || 'en' },
        components: [
          { type: 'body', parameters: template.params.map((text) => ({ type: 'text', text })) },
        ],
      },
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; error_user_msg?: string };
    messages?: { id?: string; message_status?: string }[];
    contacts?: { wa_id?: string }[];
  };
  if (!res.ok) {
    throw new Error(data.error?.error_user_msg || data.error?.message || `WhatsApp API error ${res.status}`);
  }
  const accepted = data.messages?.[0];
  console.log('whatsapp accepted', JSON.stringify({ to, kind, template: template.name, id: accepted?.id, status: accepted?.message_status, wa_id: data.contacts?.[0]?.wa_id }));
  return `${accepted?.message_status ?? 'accepted'} to ${data.contacts?.[0]?.wa_id ?? to}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return json({ ok: false, status: 'failed', message: 'Method not allowed' }, 405);
  }

  const shopUser = await isShopUser(req);

  if (!(env('WHATSAPP_TOKEN') || env('WHATSAPP_ACCESS_TOKEN')) || !env('WHATSAPP_PHONE_NUMBER_ID')) {
    return json(
      {
        ok: false,
        status: 'unconfigured',
        message: 'WhatsApp is not set up. Add WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID as function secrets.',
      },
      501,
    );
  }

  let payload: Payload;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, status: 'failed', message: 'Invalid JSON' }, 400);
  }

  const kind: Kind = payload.kind === 'ready' ? 'ready' : 'created';
  const to = String(payload.phone ?? '').replace(/\D/g, '');
  const orderNumber = String(payload.orderNumber ?? '').trim();
  if (to.length < 10) {
    return json({ ok: false, status: 'failed', message: 'Invalid WhatsApp number' }, 400);
  }
  if (!orderNumber) {
    return json({ ok: false, status: 'failed', message: 'Missing order number' }, 400);
  }

  // The app can run on the shop's local login (no Supabase user session). In that case only
  // allow messages for a real saved order whose customer phone matches the target number.
  if (!shopUser) {
    const match = await orderMatchesPhone(orderNumber, to);
    if (match !== true) {
      return json({ ok: false, status: 'failed', message: 'Please log in again' }, 401);
    }
  }

  let claimed = false;
  if (!payload.force) {
    const state = await claim(orderNumber, kind);
    if (state === 'duplicate') {
      return json({ ok: true, status: 'skipped', message: 'Already sent for this order' });
    }
    claimed = state === 'claimed';
  }

  try {
    const detail = await sendTemplate(to, kind, payload);
    if (payload.force) await recordForced(orderNumber, kind);
    return json({
      ok: true,
      status: 'sent',
      message: `${kind === 'ready' ? 'Ready message' : 'Order message'} handed to WhatsApp (${detail})`,
    });
  } catch (error) {
    if (claimed) await release(orderNumber, kind);
    return json(
      { ok: false, status: 'failed', message: error instanceof Error ? error.message : 'WhatsApp send failed' },
      400,
    );
  }
});
