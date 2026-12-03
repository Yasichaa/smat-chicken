import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requireSameOrigin } from '../_shared/cors.ts';
import { isOrderIntakeConfigured } from '../_shared/config.ts';

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405, headers);
  if (!requireSameOrigin(request)) return jsonResponse({ error: 'origin_not_allowed' }, 403, headers);
  if (!isOrderIntakeConfigured()) {
    return jsonResponse({ ordering_available: false }, 200, headers);
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase
    .from('store_settings')
    .select('orders_enabled, delivery_fee_minor, free_delivery_threshold_minor, allowed_pin_codes')
    .eq('id', 1)
    .single();
  if (error) {
    console.error('Unable to read store settings', error.code);
    return jsonResponse({ error: 'store_status_unavailable' }, 503, headers);
  }
  const configured = data.orders_enabled &&
    data.delivery_fee_minor !== null &&
    Array.isArray(data.allowed_pin_codes) &&
    data.allowed_pin_codes.length > 0;
  return jsonResponse({ ordering_available: configured }, 200, headers);
});
