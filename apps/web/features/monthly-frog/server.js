import { AccountInputError, accountClient, appOrigin, readJson } from '../../lib/account-server.js';
import { monthBounds, validAmount, validCurrency, validDay } from './budget.js';

const headers = { 'Cache-Control': 'private, no-store' };
const settingsColumns = 'currency,limit_minor';
const purchaseColumns = 'id,title,currency,amount_minor,purchased_on';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/iu;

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

function toPurchase({ id, title, currency, amount_minor, purchased_on }) {
  return { id, title, currency, amountMinor: amount_minor, purchasedOn: purchased_on };
}

async function readPurchases(table, owner, { first, last }) {
  const purchases = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const page = unwrap(await table().select(purchaseColumns).eq('user_id', owner)
      .gte('purchased_on', first).lte('purchased_on', last)
      .order('purchased_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
      .range(offset, offset + size - 1));
    purchases.push(...page.map(toPurchase));
    if (page.length < size) return purchases;
  }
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

    const settings = () => client.from('budget_frog_settings');
    const purchases = () => client.from('budget_frog_purchases');
    if (method === 'GET') {
      const month = monthBounds(new URL(request.url).searchParams.get('month'));
      if (!month) throw new AccountInputError('Choose a valid month.');
      const [row, recorded] = await Promise.all([
        settings().select(settingsColumns).eq('user_id', owner).maybeSingle(), readPurchases(purchases, owner, month),
      ]);
      return json({ settings: toSettings(unwrap(row)), purchases: recorded });
    }

    const body = await readJson(request, 4096);
    if (method === 'PUT') {
      const { currency, limitMinor } = body;
      if (!validCurrency(currency) || (limitMinor !== null && !validAmount(limitMinor))) {
        throw new AccountInputError('Enter a valid monthly limit and currency.');
      }
      const row = unwrap(await settings().upsert({ user_id: owner, currency, limit_minor: limitMinor })
        .select(settingsColumns).single());
      return json({ settings: toSettings(row) });
    }

    const { id } = body;
    if (typeof id !== 'string' || !uuid.test(id)) throw new AccountInputError('Choose a valid purchase.');
    if (method === 'DELETE') {
      unwrap(await purchases().delete().eq('user_id', owner).eq('id', id));
      return json({ ok: true });
    }

    const { currency, amountMinor, purchasedOn } = body;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 400 || !validCurrency(currency) || !validAmount(amountMinor) || !validDay(purchasedOn)) {
      throw new AccountInputError('Check the item name, amount paid, and purchase date.');
    }
    unwrap(await purchases().upsert({ user_id: owner, id, title, currency, amount_minor: amountMinor, purchased_on: purchasedOn },
      { onConflict: 'user_id,id', ignoreDuplicates: true }));
    const row = unwrap(await purchases().select(purchaseColumns).eq('user_id', owner).eq('id', id).single());
    return json({ purchase: toPurchase(row) });
  } catch (error) {
    if (error instanceof AccountInputError) return json({ message: error.message }, 400);
    return json({ message: 'The budget frog could not reach your account. Try again.' }, 503);
  }
}
