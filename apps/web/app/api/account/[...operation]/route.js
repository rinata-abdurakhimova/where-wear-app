import { NextResponse } from 'next/server';
import {
  AccountInputError, accountClient, appOrigin, field, photoForm, readJson, reviewWardrobePhoto, validatedProfile,
  validatedStores, validatedWardrobeItem, wardrobeColumns,
} from '../../../../lib/account-server.js';
import { favoriteSnapshot, validatedFavorite } from '../../../../lib/favorites.js';
import { purchaseAction } from '../../../../features/purchases/server.js';

export const runtime = 'nodejs';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const guest = { user: null, profile: null, storeIds: [], websites: [], items: [], wardrobe: [] };
const json = (body, status = 200) => NextResponse.json(body, { status, headers: privateHeaders });
const failure = (message, status) => json({ message }, status);
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/iu;

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

async function readPages(query) {
  const rows = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const page = unwrap(await query().range(offset, offset + size - 1));
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

async function readAccount(client, user) {
  const [settings, items, wardrobe] = await Promise.all([
    client.from('account_settings').select('profile, store_ids, websites').eq('user_id', user.id).maybeSingle(),
    readPages(() => client.from('saved_items').select('snapshot, saved_at').eq('user_id', user.id)
      .order('saved_at', { ascending: false }).order('item_key')),
    readPages(() => client.from('wardrobe_items').select(wardrobeColumns).eq('user_id', user.id)
      .order('created_at', { ascending: false }).order('id')),
  ]);
  const preferences = unwrap(settings);
  return {
    configured: true, user: { id: user.id, email: user.email },
    profile: preferences?.profile ?? null,
    storeIds: preferences?.store_ids ?? [], websites: preferences?.websites ?? [],
    items: items.map(({ snapshot, saved_at }) => ({ ...snapshot, savedAt: saved_at })),
    wardrobe,
  };
}

async function authAction(client, request, action) {
  if (action === 'sign-out') {
    const { error } = await client.auth.signOut({ scope: 'local' });
    return error ? failure('Could not sign out. Try again.', 503) : json({ ok: true });
  }
  const body = await readJson(request);
  const email = field(body.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new AccountInputError('Enter a valid email address.');
  const callback = new URL('/auth/confirm', appOrigin(request));
  if (action === 'resend-confirmation') {
    const { error } = await client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callback.href } });
    if (error?.status === 429) return failure('Wait a minute before requesting another confirmation email.', 429);
    if (error?.status >= 500 || error?.code === 'email_address_not_authorized') {
      return failure('Could not send a confirmation email. Try again later.', 503);
    }
    return json({ message: 'If this account still needs confirmation, a fresh email is on its way.' });
  }
  if (action === 'forgot') {
    callback.searchParams.set('recovery', '1');
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: callback.href });
    return error && (error.status === 429 || error.status >= 500)
      ? failure('Could not send the reset email. Try again later.', error.status === 429 ? 429 : 503)
      : json({ message: 'If this email has an account, a password reset link is on its way.' });
  }
  const password = body.password;
  if (typeof password !== 'string' || !password.length || password.length > 128) {
    throw new AccountInputError('Enter a valid password.');
  }
  if (action === 'sign-in') {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) return json({ signedIn: true });
    if (error.status === 429) return failure('Too many attempts. Try again later.', 429);
    if (error.status >= 500) return failure('Sign-in is temporarily unavailable.', 503);
    return failure(error.code === 'email_not_confirmed' ? 'Confirm your email before signing in.' : 'Check your email and password.', 400);
  }
  if (password.length < 8) throw new AccountInputError('Use at least eight characters for the password.');
  const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: callback.href } });
  if (error?.status === 429) return failure('Wait a minute before trying again.', 429);
  if (error?.status >= 500) return failure('Could not register right now. Try again later.', 503);
  if (error?.code === 'weak_password') return failure('Choose a stronger password.', 400);
  if (error && !['user_already_exists', 'email_exists'].includes(error.code)) return failure('Could not register. Check your email and password.', 400);
  if (data?.session) return json({ signedIn: true });
  return json({ message: `If your email still needs verification, we’ve sent a confirmation link to ${email}. Check your inbox and open the link to finish signing up.` });
}

async function wardrobeAction(client, user, request, id, operation) {
  const table = () => client.from('wardrobe_items');
  const owned = (query) => query.eq('user_id', user.id).eq('id', id);
  if (request.method === 'POST' && id === 'review' && !operation) {
    const { bytes } = await photoForm(request);
    try {
      return json(await reviewWardrobePhoto(bytes));
    } catch {
      return failure('Photo analysis is unavailable. You can enter the details manually.', 503);
    }
  }
  if (request.method === 'POST' && !id) {
    const { form, bytes } = await photoForm(request);
    let details;
    try {
      const value = form.get('details');
      if (typeof value !== 'string' || value.length > 8192) throw new Error();
      details = JSON.parse(value);
    } catch {
      throw new AccountInputError('Enter the wardrobe item details.');
    }
    const item = unwrap(await table().insert({
      ...validatedWardrobeItem(details), photo: '\\x' + bytes.toString('hex'), user_id: user.id,
    }).select(wardrobeColumns).single());
    return json({ item }, 201);
  }
  if (!uuid.test(id ?? '')) return failure('This wardrobe item could not be found.', 404);
  if (request.method === 'GET' && operation === 'photo') {
    const item = unwrap(await owned(table().select('photo')).maybeSingle());
    if (!item) return failure('This wardrobe item could not be found.', 404);
    return new Response(Buffer.from(item.photo.slice(2), 'hex'), {
      headers: { ...privateHeaders, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  if (request.method === 'PATCH' && !operation) {
    const details = validatedWardrobeItem(await readJson(request, 8192));
    const item = unwrap(await owned(table().update(details)).select(wardrobeColumns).maybeSingle());
    return item ? json({ item }) : failure('This wardrobe item could not be found.', 404);
  }
  if (request.method === 'DELETE' && !operation) {
    unwrap(await owned(table().delete()));
    return json({ ok: true });
  }
  return failure('This account action could not be found.', 404);
}

async function accountRequest(request, { params }) {
  const [area, action, target, ...extra] = (await params).operation;
  const method = request.method;
  if (extra.length) return failure('This account action could not be found.', 404);
  try {
    if (method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' ||
        (request.headers.has('origin') && request.headers.get('origin') !== appOrigin(request)))) {
      return failure('This request must come from WhereWear.', 403);
    }
    const client = await accountClient();
    const sessionRequest = method === 'GET' && area === 'session' && !action;
    if (!client) return sessionRequest ? json({ ...guest, configured: false }) : failure('Accounts are not configured for this site.', 503);
    if (method === 'POST' && area === 'auth' && !target &&
        ['sign-in', 'sign-up', 'sign-out', 'forgot', 'resend-confirmation'].includes(action)) {
      return await authAction(client, request, action);
    }
    const { data, error } = await client.auth.getUser();
    if (error && error.name !== 'AuthSessionMissingError' && ![401, 403].includes(error.status)) throw error;
    const user = error ? null : data.user;
    if (sessionRequest) return json(user ? await readAccount(client, user) : { ...guest, configured: true });
    if (!user) return failure('Sign in to use your WhereWear account.', 401);
    if (area === 'auth' && action === 'password' && !target && method === 'POST') {
      const { password } = await readJson(request);
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new AccountInputError('Use 8 to 128 characters for the password.');
      const { error: updateError } = await client.auth.updateUser({ password });
      return updateError ? failure('Could not change the password. Choose a different password and try again.', 400)
        : json({ message: 'Password updated.' });
    }
    if (area === 'wardrobe') return await wardrobeAction(client, user, request, action, target);
    if (area === 'purchases' && !action && ['GET', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      try {
        return json(await purchaseAction(client, user.id, request));
      } catch (error) {
        if (['PGRST205', '42P01'].includes(error.code)) return failure('My Purchases needs the budget database migration.', 503);
        if (['PGRST204', '42703'].includes(error.code)) return failure('Saving product cards requires the purchase cards database migration.', 503);
        throw error;
      }
    }
    if (area === 'settings' && !action && method === 'PATCH') {
      const body = await readJson(request);
      const row = { user_id: user.id };
      if (Object.hasOwn(body, 'profile')) row.profile = validatedProfile(body.profile);
      if (Object.hasOwn(body, 'storeIds') || Object.hasOwn(body, 'websites')) Object.assign(row, validatedStores(body));
      if (Object.keys(row).length === 1) throw new AccountInputError('Choose account settings to save.');
      const settings = unwrap(await client.from('account_settings').upsert(row).select('profile,store_ids,websites').single());
      return json({ profile: settings.profile, storeIds: settings.store_ids, websites: settings.websites });
    }
    if (area === 'favorites' && !action && method === 'PUT') {
      let item;
      try {
        item = validatedFavorite(await readJson(request));
      } catch (error) {
        throw new AccountInputError(error.message);
      }
      unwrap(await client.from('saved_items').upsert({ user_id: user.id, item_key: item.key, snapshot: item },
        { onConflict: 'user_id,item_key', ignoreDuplicates: true }));
      const saved = unwrap(await client.from('saved_items').select('snapshot,saved_at')
        .eq('user_id', user.id).eq('item_key', item.key).maybeSingle());
      return json({ item: saved && { ...saved.snapshot, savedAt: saved.saved_at } });
    }
    if (area === 'favorites' && !action && method === 'DELETE') {
      const { key } = await readJson(request);
      if (!/^(?:live|demo):.+/us.test(field(key, 2000))) throw new AccountInputError('Choose an item to remove.');
      unwrap(await client.from('saved_items').delete().eq('user_id', user.id).eq('item_key', key));
      return json({ ok: true });
    }
    if (area === 'import' && !action && method === 'POST') {
      const body = await readJson(request, 6 * 1024 * 1024);
      const { store_ids, websites } = validatedStores(body);
      if (!Array.isArray(body.items)) throw new AccountInputError('The browser data could not be read.');
      let items;
      try {
        items = body.items.map((item) => validatedFavorite(favoriteSnapshot(item, 'demo')));
      } catch (error) {
        throw new AccountInputError(error.message);
      }
      unwrap(await client.rpc('import_local_account', {
        local_profile: body.profile ? validatedProfile(body.profile) : null,
        local_store_ids: store_ids, local_websites: websites, local_items: items,
      }));
      return json(await readAccount(client, user));
    }
    return failure('This account action could not be found.', 404);
  } catch (error) {
    if (error instanceof AccountInputError) return failure(error.message, 400);
    return failure('Your account could not be reached. Try again.', 503);
  }
}

export { accountRequest as GET, accountRequest as POST, accountRequest as PATCH, accountRequest as PUT, accountRequest as DELETE };
