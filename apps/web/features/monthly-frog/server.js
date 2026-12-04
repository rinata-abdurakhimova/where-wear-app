import { AccountInputError, accountClient, appOrigin, readJson } from '../../lib/account-server.js';
import { validAmount, validCurrency } from './budget.js';

const headers = { 'Cache-Control': 'private, no-store' };
const settingsColumns = 'currency,limit_minor';

function json(body, status = 200) {
  return Response.json(body, { status, headers });
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

function toSettings(row) {
  return row && { currency: row.currency, limitMinor: row.limit_minor };
}

export async function monthlyFrogRequest(request) {
  const method = request.method;
  try {
    if (method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' ||
      (request.headers.has('origin') && request.headers.get('origin') !== appOrigin(request)))) {
      return json({ message: 'This request must come from WhereWear.' }, 403);
    }
    const client = await accountClient();
    if (!client) return json({ message: 'Accounts are unavailable on this site.' }, 503);
    const { data, error } = await client.auth.getUser();
    if (error && error.name !== 'AuthSessionMissingError' && ![401, 403].includes(error.status)) throw error;
    const owner = error ? null : data.user?.id;
    if (!owner) return json({ message: 'Sign in to use the budget frog.' }, 401);
    if (request.headers.get('x-budget-account') !== owner) {
      return json({ message: 'Your signed-in account has changed. Reload and try again.' }, 409);
    }

    const settings = client.from('budget_frog_settings');
    if (method === 'GET') {
      const row = unwrap(await settings.select(settingsColumns).eq('user_id', owner).maybeSingle());
      return json({ settings: toSettings(row) });
    }

    const { currency, limitMinor } = await readJson(request, 4096);
    if (!validCurrency(currency) || (limitMinor !== null && !validAmount(limitMinor))) {
      throw new AccountInputError('Enter a valid monthly limit and currency.');
    }
    const row = unwrap(await settings.upsert({ user_id: owner, currency, limit_minor: limitMinor })
      .select(settingsColumns).single());
    return json({ settings: toSettings(row) });
  } catch (error) {
    if (error instanceof AccountInputError) return json({ message: error.message }, 400);
    return json({ message: 'The budget frog could not reach your account. Try again.' }, 503);
  }
}
