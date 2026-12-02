'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const Context = createContext(null);
const empty = { user: null, configured: true, profile: null, storeIds: [], websites: [], items: [], wardrobe: [] };

export async function accountRequest(path, method = 'GET', body) {
  const multipart = body instanceof FormData;
  const response = await fetch('/api/account/' + path, {
    method, cache: 'no-store',
    ...(body && { body: multipart ? body : JSON.stringify(body) }),
    ...(body && !multipart && { headers: { 'Content-Type': 'application/json' } }),
  }).catch(() => { throw new Error('Your account could not be reached. Try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.message ?? 'Your account could not be reached. Try again.');
  return data;
}

export function AccountProvider({ children }) {
  const [account, setAccount] = useState(null);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const data = await accountRequest('session');
      if (revision.current === request) setAccount(data);
      return data;
    } catch (error) {
      if (revision.current === request) setAccount({ ...empty, error: error.message });
      throw error;
    }
  }, []);

  useEffect(() => {
    const update = () => { void refresh().catch(() => {}); };
    update();
    window.addEventListener('focus', update);
    return () => {
      revision.current += 1;
      window.removeEventListener('focus', update);
    };
  }, [refresh]);

  function apply(update, owner = account?.user?.id) {
    revision.current += 1;
    setAccount((current) => current?.user?.id === owner && current ? update(current) : current);
  }

  async function saveSettings(settings) {
    const data = await accountRequest('settings', 'PATCH', settings);
    apply((current) => ({ ...current, ...data }));
  }

  async function saveFavorite(snapshot, owner) {
    const { item } = await accountRequest('favorites', 'PUT', snapshot);
    if (!item) return;
    apply((current) => ({ ...current, items: [item, ...current.items.filter(({ key }) => key !== item.key)]
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.key.localeCompare(b.key)) }), owner);
  }

  async function removeFavorite(key) {
    await accountRequest('favorites', 'DELETE', { key });
    apply((current) => ({ ...current, items: current.items.filter((entry) => entry.key !== key) }));
  }

  async function saveWardrobe(id, details, photo) {
    const form = new FormData();
    if (!id) {
      form.set('photo', photo);
      form.set('details', JSON.stringify(details));
    }
    const { item } = await (id ? accountRequest('wardrobe/' + id, 'PATCH', details) : accountRequest('wardrobe', 'POST', form));
    apply((current) => ({ ...current, wardrobe: id
      ? current.wardrobe.map((entry) => entry.id === id ? item : entry) : [item, ...current.wardrobe] }));
  }

  async function removeWardrobe(id) {
    await accountRequest('wardrobe/' + id, 'DELETE');
    apply((current) => ({ ...current, wardrobe: current.wardrobe.filter((entry) => entry.id !== id) }));
  }

  async function importLocal(data) {
    const updated = await accountRequest('import', 'POST', data);
    apply((current) => updated.user?.id === current.user?.id ? updated : current);
  }

  async function signOut() {
    await accountRequest('auth/sign-out', 'POST');
    revision.current += 1;
    setAccount(empty);
  }

  return <Context.Provider value={{
    account, refresh, saveSettings, saveFavorite, removeFavorite, saveWardrobe, removeWardrobe, importLocal, signOut,
  }}>{children}</Context.Provider>;
}

export function useAccountActions() {
  return useContext(Context);
}

export function useAccount() {
  return useAccountActions().account;
}
