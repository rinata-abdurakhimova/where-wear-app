import { createHash } from 'node:crypto';
import { currencies } from '../../lib/account-fields.js';
import { AccountInputError, readJson } from '../../lib/account-server.js';
import { normalizePurchaseCard } from './purchase-card.js';
import { purchaseId, purchaseIdentity, purchaseProduct, validPurchaseAmount, validPurchaseDay } from './purchases.js';

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/iu;

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

function toPurchase(row) {
  return { id: row.id, title: row.title, currency: row.currency, amountMinor: row.amount_minor,
    purchasedOn: row.purchased_on, createdAt: row.created_at, productSnapshot: normalizePurchaseCard(row.product_snapshot) };
}

async function readPurchases(table, owner) {
  const items = [];
  const step = 500;
  for (let offset = 0; ; offset += step) {
    const rows = unwrap(await table().select('*').eq('user_id', owner).order('purchased_on', { ascending: false })
      .order('created_at', { ascending: false }).order('id').range(offset, offset + step - 1));
    items.push(...rows.map(toPurchase));
    if (rows.length < step) return items;
  }
}

export async function purchaseAction(client, owner, request) {
  const table = () => client.from('budget_frog_purchases');
  if (request.method === 'GET') return { owner, items: await readPurchases(table, owner) };

  const body = await readJson(request, 128 * 1024);
  if (body.owner !== owner) throw new AccountInputError('Your signed-in account has changed. Reload and try again.');

  if (request.method === 'DELETE') {
    const all = body.all === true && !Object.hasOwn(body, 'id');
    if (!all && (typeof body.id !== 'string' || !uuid.test(body.id))) {
      throw new AccountInputError('Choose a purchase to remove.');
    }
    const deletion = table().delete().eq('user_id', owner);
    unwrap(await (all ? deletion : deletion.eq('id', body.id)));
    return { ok: true };
  }

  const product = purchaseProduct(body.product);
  if (!product) throw new AccountInputError('Choose a product to mark as purchased.');
  const productSnapshot = normalizePurchaseCard(body.productSnapshot);
  if (body.productSnapshot != null && !productSnapshot) throw new AccountInputError('The product card has an invalid link or details.');
  const id = purchaseId(createHash('sha256').update(purchaseIdentity(product.key)).digest());
  const readItem = async () => unwrap(await table().select('*').eq('user_id', owner).eq('id', id).maybeSingle());
  const attachCard = async () => unwrap(await table().update({ product_snapshot: productSnapshot }).eq('user_id', owner).eq('id', id)
    .is('product_snapshot', null).select('*').maybeSingle());

  if (request.method === 'PATCH') {
    if (!productSnapshot) throw new AccountInputError('Choose a product card to save.');
    const row = await attachCard() ?? await readItem();
    if (!row) throw new AccountInputError('This purchase was removed.');
    return { item: toPurchase(row) };
  }

  const { amountMinor, currency, purchasedOn } = body;
  if (!validPurchaseAmount(amountMinor) || !currencies.includes(currency) || !validPurchaseDay(purchasedOn)) {
    throw new AccountInputError('Check the amount paid, currency, and purchase date.');
  }
  unwrap(await table().upsert({ user_id: owner, id, title: product.title, currency,
    amount_minor: amountMinor, purchased_on: purchasedOn, ...(productSnapshot && { product_snapshot: productSnapshot }) },
    { onConflict: 'user_id,id', ignoreDuplicates: true }));
  let row = await readItem();
  if (row && productSnapshot && !row.product_snapshot) row = await attachCard() ?? await readItem();
  if (!row) throw new AccountInputError('This purchase was removed. Try marking it again.');
  return { item: toPurchase(row) };
}
