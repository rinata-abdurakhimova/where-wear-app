import { NextResponse } from 'next/server';
import { accountClient, appOrigin } from '../../../lib/account-server.js';

export const runtime = 'nodejs';

function redirect(request, target) {
  const response = NextResponse.redirect(new URL(target, appOrigin(request)), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

async function confirm(request, { code, tokenHash, type, recovery }) {
  const client = await accountClient();
  let completed = false;
  if (client && (code || (tokenHash && ['email', 'signup', 'recovery'].includes(type)))) {
    const { error } = code ? await client.auth.exchangeCodeForSession(code)
      : await client.auth.verifyOtp({ token_hash: tokenHash, type });
    completed = !error;
  }
  const target = completed ? (recovery ? '/account/reset-password' : '/account') : '/account?auth=expired';
  return redirect(request, target);
}

export function GET(request) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const recovery = type === 'recovery' || searchParams.get('recovery') === '1';
  if (tokenHash && ['email', 'signup', 'recovery'].includes(type)) {
    const query = new URLSearchParams({ token_hash: tokenHash, type });
    return redirect(request, '/auth/verify?' + query);
  }
  return confirm(request, { code, recovery });
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  const sameOrigin = request.headers.get('sec-fetch-site') === 'same-origin';
  if (origin !== appOrigin(request) && !(origin === 'null' && sameOrigin)) {
    return new Response('This request must come from WhereWear.', { status: 403 });
  }
  if (Number(request.headers.get('content-length')) > 2048 ||
      !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return redirect(request, '/account?auth=expired');
  }
  const form = await request.formData().catch(() => null);
  if (!form) return redirect(request, '/account?auth=expired');
  const tokenHash = form.get('token_hash');
  const type = form.get('type');
  if (typeof tokenHash !== 'string' || tokenHash.length > 256) return redirect(request, '/account?auth=expired');
  return confirm(request, { tokenHash, type, recovery: type === 'recovery' });
}
