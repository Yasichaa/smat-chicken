import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requireSameOrigin } from '../_shared/cors.ts';
import { isValidTrackingToken } from '../_shared/tracking.ts';

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405, headers);
  if (!requireSameOrigin(request)) return jsonResponse({ error: 'origin_not_allowed' }, 403, headers);
  if (!Deno.env.get('SUPABASE_URL') || !Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
    return jsonResponse({ error: 'tracking_not_configured' }, 503, headers);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 8_000) return jsonResponse({ error: 'request_too_large' }, 413, headers);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_request' }, 400, headers);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_request' }, 400, headers);
  }
  if (typeof body.order_code !== 'string' ||
      !/^ZAF-\d{6}-[A-F0-9]{16}$/.test(body.order_code) ||
      !isValidTrackingToken(body.tracking_token)) {
    return jsonResponse({ error: 'order_not_found' }, 404, headers);
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.rpc('get_order_tracking', {
    p_order_code: body.order_code,
    p_tracking_token: body.tracking_token,
  });
  if (error) {
    console.error('Tracking lookup failed', error.code);
    return jsonResponse({ error: 'tracking_unavailable' }, 503, headers);
  }
  if (!data) return jsonResponse({ error: 'order_not_found' }, 404, headers);
  return jsonResponse({ order: data }, 200, headers);
});
