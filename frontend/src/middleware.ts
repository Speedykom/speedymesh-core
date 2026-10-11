import { NextRequest, NextResponse } from 'next/server';
import { collectPublicEnv } from '@/common/config/public-env';
import {
  buildContentSecurityPolicy,
  cspHeaderName,
  cspMode,
  generateNonce,
  NONCE_HEADER,
} from '@/common/config/content-security-policy';

// Builds the Content Security Policy for every page request from this
// deployment's runtime configuration, with a fresh nonce (SPEED-1308). See
// src/common/config/content-security-policy.ts.
export function middleware(request: NextRequest) {
  const header = cspHeaderName(
    cspMode(process.env.CONTENT_SECURITY_POLICY_MODE)
  );
  if (!header) return NextResponse.next();

  const nonce = generateNonce();
  const policy = buildContentSecurityPolicy({
    env: collectPublicEnv(),
    nonce,
    isDev: process.env.NODE_ENV !== 'production',
  });

  // _document.tsx reads the nonce from the request. Setting it here also
  // overwrites any x-nonce the client sent.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(header, policy);
  return response;
}

export const config = {
  // Node, not the edge runtime: the policy is built from the server's own
  // environment, the same one _document.tsx reads window.__ENV from.
  runtime: 'nodejs',
  matcher: [
    {
      // Pages only. Static files, the image optimizer and API routes carry no
      // HTML, and a prefetch is not rendered as a page.
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
