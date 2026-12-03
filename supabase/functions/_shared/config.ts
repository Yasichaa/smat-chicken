const notificationKeys = [
  'TRACKING_TOKEN_SECRET',
  'NOTIFICATION_DISPATCH_SECRET',
  'META_ACCESS_TOKEN',
  'META_PHONE_NUMBER_ID',
  'META_GRAPH_API_VERSION',
  'META_TEMPLATE_ORDER_CREATED',
  'META_TEMPLATE_ORDER_STATUS',
  'META_TEMPLATE_LANGUAGE',
];

export function getPublicSiteOrigin() {
  try {
    const url = new URL(Deno.env.get('PUBLIC_SITE_URL') ?? '');
    if (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

export function isWhatsAppConfigured() {
  if (notificationKeys.some((key) => !Deno.env.get(key))) return false;
  if ((Deno.env.get('TRACKING_TOKEN_SECRET') ?? '').length < 32 ||
      (Deno.env.get('NOTIFICATION_DISPATCH_SECRET') ?? '').length < 32) return false;
  if (!/^v\d+\.\d+$/.test(Deno.env.get('META_GRAPH_API_VERSION') ?? '')) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(Deno.env.get('META_PHONE_NUMBER_ID') ?? '')) return false;
  return Boolean(getPublicSiteOrigin());
}

export function isOrderIntakeConfigured() {
  return Deno.env.get('ORDERS_ENABLED') === 'true' &&
    Deno.env.get('NOTIFICATIONS_ENABLED') === 'true' &&
    Boolean(Deno.env.get('SUPABASE_URL')) &&
    Boolean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) &&
    isWhatsAppConfigured();
}
