import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requireSameOrigin } from '../_shared/cors.ts';
import { getPublicSiteOrigin, isWhatsAppConfigured } from '../_shared/config.ts';
import { makeTrackingToken } from '../_shared/tracking.ts';

function constantTimeEqual(left: string, right: string) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return mismatch === 0;
}

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

async function sendTemplate(phone: string, templateName: string, parameters: string[]) {
  const version = required('META_GRAPH_API_VERSION');
  if (!/^v\d+\.\d+$/.test(version)) throw new Error('Invalid Meta Graph API version');
  const response = await fetch(
    `https://graph.facebook.com/${version}/${required('META_PHONE_NUMBER_ID')}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${required('META_ACCESS_TOKEN')}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone.replace('+', ''),
        type: 'template',
        template: {
          name: templateName,
          language: { code: required('META_TEMPLATE_LANGUAGE') },
          components: [{
            type: 'body',
            parameters: parameters.map((text) => ({ type: 'text', text })),
          }],
        },
      }),
    },
  );
  if (!response.ok) throw new Error(`meta_http_${response.status}`);
}

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405, headers);
  const expectedSecret = Deno.env.get('NOTIFICATION_DISPATCH_SECRET') ?? '';
  const suppliedSecret = request.headers.get('x-dispatch-secret') ?? '';
  if (!expectedSecret || !constantTimeEqual(expectedSecret, suppliedSecret)) {
    return jsonResponse({ error: 'unauthorized' }, 401, headers);
  }
  if (request.headers.has('origin') && !requireSameOrigin(request)) {
    return jsonResponse({ error: 'origin_not_allowed' }, 403, headers);
  }

  if (!Deno.env.get('SUPABASE_URL') || !Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
      Deno.env.get('NOTIFICATIONS_ENABLED') !== 'true' || !isWhatsAppConfigured()) {
    console.error('WhatsApp dispatch configuration incomplete');
    return jsonResponse({ error: 'notification_not_configured' }, 503, headers);
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  let limit = 20;
  try {
    const body = await request.json();
    if (Number.isInteger(body.limit)) limit = Math.max(1, Math.min(50, body.limit));
  } catch {
    // Empty scheduler requests use the default batch size.
  }

  const { data: events, error: claimError } = await supabase.rpc('claim_notification_outbox', {
    p_limit: limit,
  });
  if (claimError) {
    console.error('Unable to claim notification events', claimError.code);
    return jsonResponse({ error: 'notification_queue_unavailable' }, 503, headers);
  }

  let sent = 0;
  let failed = 0;
  for (const event of events ?? []) {
    try {
      const { data: order, error: orderError } = await supabase
        .from('orders')
        .select('order_code, phone_e164, status, whatsapp_opt_in_at')
        .eq('id', event.order_id)
        .single();
      if (orderError || !order) throw new Error('order_unavailable');
      if (!order.whatsapp_opt_in_at) {
        await supabase.from('notification_outbox').update({
          status: 'skipped',
          claimed_at: null,
        }).eq('id', event.id);
        continue;
      }

      const token = await makeTrackingToken(event.order_id, required('TRACKING_TOKEN_SECRET'));
      const trackingUrl = `${getPublicSiteOrigin()}/track/${encodeURIComponent(order.order_code)}/${token}`;
      const isCreated = event.event_type === 'order_created';
      const templateName = required(isCreated ? 'META_TEMPLATE_ORDER_CREATED' : 'META_TEMPLATE_ORDER_STATUS');
      const parameters = isCreated
        ? [order.order_code, trackingUrl]
        : [order.order_code, (event.order_status || order.status).replaceAll('_', ' '), trackingUrl];
      await sendTemplate(order.phone_e164, templateName, parameters);
      const { error: deliveredError } = await supabase.from('notification_outbox').update({
        status: 'sent',
        sent_at: new Date().toISOString(),
        claimed_at: null,
        last_error: null,
      }).eq('id', event.id);
      if (deliveredError) {
        console.error('WhatsApp accepted but outbox update failed', deliveredError.code);
        failed += 1;
        continue;
      }
      sent += 1;
    } catch (error) {
      const attemptCount = Number(event.attempt_count) || 1;
      const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(attemptCount - 1, 7)));
      const reason = error instanceof Error && /^meta_http_\d+$/.test(error.message)
        ? error.message
        : 'delivery_failed';
      const { error: updateError } = await supabase.from('notification_outbox').update({
        status: 'failed',
        claimed_at: null,
        next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
        last_error: reason,
      }).eq('id', event.id);
      if (updateError) console.error('Unable to record notification retry', updateError.code);
      failed += 1;
    }
  }
  return jsonResponse({ processed: (events ?? []).length, sent, failed }, 200, headers);
});
