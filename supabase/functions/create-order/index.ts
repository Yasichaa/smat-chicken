import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requireSameOrigin } from '../_shared/cors.ts';
import { getPublicSiteOrigin, isOrderIntakeConfigured } from '../_shared/config.ts';
import { makeTrackingToken } from '../_shared/tracking.ts';

function validAddress(address: Record<string, unknown>) {
  const required = ['house', 'street', 'area', 'city', 'district', 'state', 'pin'];
  return required.every((key) =>
    typeof address[key] === 'string' &&
    (address[key] as string).trim().length > 0 &&
    (address[key] as string).length <= 180
  ) && /^\d{6}$/.test(address.pin as string) &&
    (address.instructions === undefined ||
      (typeof address.instructions === 'string' && address.instructions.length <= 500));
}

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405, headers);
  if (!requireSameOrigin(request)) return jsonResponse({ error: 'origin_not_allowed' }, 403, headers);
  if (!isOrderIntakeConfigured()) return jsonResponse({ error: 'ordering_not_configured' }, 503, headers);

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 32_000) return jsonResponse({ error: 'request_too_large' }, 413, headers);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_request' }, 400, headers);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_request' }, 400, headers);
  }

  const customer = body.customer as Record<string, unknown> | undefined;
  const address = body.address as Record<string, unknown> | undefined;
  const items = body.items;
  if (!customer || !address || !validAddress(address) ||
      typeof body.request_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.request_id) ||
      typeof customer.name !== 'string' || customer.name.trim().length < 2 ||
      customer.name.trim().length > 120 ||
      typeof customer.phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(customer.phone) ||
      body.whatsapp_opt_in !== true || !Array.isArray(items) ||
      items.length < 1 || items.length > 20) {
    return jsonResponse({ error: 'invalid_order_details' }, 400, headers);
  }

  const normalizedItems: Array<{ variant_id: string; quantity: number }> = [];
  for (const item of items) {
    if (!item || typeof item.variant_id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.variant_id) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return jsonResponse({ error: 'invalid_order_items' }, 400, headers);
    }
    normalizedItems.push({ variant_id: item.variant_id, quantity: item.quantity });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const orderId = body.request_id;
  const trackingToken = await makeTrackingToken(
    orderId,
    Deno.env.get('TRACKING_TOKEN_SECRET')!,
  );
  const { data: order, error } = await supabase.rpc('create_order', {
    p_order_id: orderId,
    p_idempotency_key: orderId,
    p_tracking_token: trackingToken,
    p_customer_name: customer.name.trim(),
    p_phone_e164: customer.phone,
    p_address: {
      house: (address.house as string).trim(),
      street: (address.street as string).trim(),
      area: (address.area as string).trim(),
      city: (address.city as string).trim(),
      district: (address.district as string).trim(),
      state: (address.state as string).trim(),
      pin: (address.pin as string).trim(),
      instructions: typeof address.instructions === 'string' ? address.instructions.trim() : '',
    },
    p_items: normalizedItems,
    p_whatsapp_opt_in: true,
  });

  if (error || !order) {
    const message = error?.message ?? '';
    if (message.includes('delivery_unavailable')) {
      return jsonResponse({ error: 'delivery_unavailable' }, 422, headers);
    }
    if (message.includes('item_unavailable')) {
      return jsonResponse({ error: 'item_unavailable' }, 409, headers);
    }
    if (message.includes('orders_not_configured')) {
      return jsonResponse({ error: 'ordering_not_configured' }, 503, headers);
    }
    console.error('Order creation failed', error?.code ?? 'unknown');
    return jsonResponse({ error: 'order_creation_failed' }, 500, headers);
  }

  const origin = getPublicSiteOrigin()!;
  const trackingUrl = `${origin}/track/${encodeURIComponent(order.order_code)}/${trackingToken}`;
  const dispatchUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/dispatch-whatsapp`;
  try {
    await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dispatch-secret': Deno.env.get('NOTIFICATION_DISPATCH_SECRET')!,
      },
      body: JSON.stringify({ limit: 10 }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (dispatchError) {
    console.error('Notification dispatch deferred', dispatchError instanceof Error ? dispatchError.name : 'unknown');
  }

  return jsonResponse({
    order_code: order.order_code,
    tracking_token: trackingToken,
    tracking_url: trackingUrl,
    status: order.status ?? 'received',
    subtotal_minor: order.subtotal_minor,
    delivery_minor: order.delivery_minor,
    total_minor: order.total_minor,
  }, 201, headers);
});
