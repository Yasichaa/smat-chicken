import { getPublicSiteOrigin } from './config.ts';

export function corsHeaders(request: Request) {
  const configuredOrigin = getPublicSiteOrigin();
  const requestOrigin = request.headers.get('origin') ?? '';
  let allowedOrigin = '';

  if (configuredOrigin && requestOrigin) {
    try {
      if (configuredOrigin === new URL(requestOrigin).origin) {
        allowedOrigin = requestOrigin;
      }
    } catch {
      allowedOrigin = '';
    }
  }

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dispatch-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

export function jsonResponse(body: unknown, status: number, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function requireSameOrigin(request: Request) {
  const configuredOrigin = getPublicSiteOrigin();
  const requestOrigin = request.headers.get('origin');
  if (!configuredOrigin || !requestOrigin) return false;
  try {
    return configuredOrigin === new URL(requestOrigin).origin;
  } catch {
    return false;
  }
}
