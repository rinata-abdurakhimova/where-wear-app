'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { accountRequest, useAccount } from '../../lib/account-provider';

const Context = createContext(null);

export function PurchasesProvider({ children }) {
  const owner = useAccount()?.user?.id;
  const [snapshot, setSnapshot] = useState(null);
  const revision = useRef(0);
  const activeOwner = useRef(null);
  const mutationQueue = useRef(Promise.resolve());
  const current = owner && snapshot?.owner === owner ? snapshot : null;

  const refresh = useCallback(async () => {
    if (!owner) return;
    const attempt = ++revision.current;
    try {
      const data = await accountRequest('purchases');
      if (data.owner !== owner) throw new Error('Your signed-in account has changed. Reload and try again.');
      if (revision.current === attempt) setSnapshot({ ...data, error: '' });
    } catch (failure) {
      if (revision.current === attempt) setSnapshot((previous) => ({ owner, error: failure.message,
        items: previous?.owner === owner ? previous.items : null }));
    }
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    activeOwner.current = owner;
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      activeOwner.current = null;
      revision.current += 1;
      window.removeEventListener('focus', refresh);
    };
  }, [owner, refresh]);

  function updateItems(update) {
    if (activeOwner.current !== owner) return;
    revision.current += 1;
    setSnapshot((previous) => previous?.owner === owner && previous.items
      ? { owner, items: update(previous.items), error: '' } : previous);
  }

  function applyItem(item) {
    updateItems((items) => [item, ...items.filter(({ id }) => id !== item.id)].sort((a, b) =>
      b.purchasedOn.localeCompare(a.purchasedOn) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)));
  }

  function changePurchases(method, body, apply) {
    const mutation = mutationQueue.current.then(async () => {
      const data = await accountRequest('purchases', method, { ...body, owner });
      apply(data);
    });
    mutationQueue.current = mutation.catch(() => {});
    return mutation;
  }

  function markPurchased(product, details) {
    return changePurchases('PUT', { ...details, product }, ({ item }) => applyItem(item));
  }

  function saveProductCard(product, productSnapshot) {
    return changePurchases('PATCH', { product, productSnapshot }, ({ item }) => applyItem(item));
  }

  function removePurchase(id) {
    return changePurchases('DELETE', { id }, () => updateItems((items) => items.filter((item) => item.id !== id)));
  }

  function clearPurchases() {
    return changePurchases('DELETE', { all: true }, () => updateItems(() => []));
  }

  return <Context.Provider value={{ items: current?.items, error: current?.error, refresh,
    markPurchased, saveProductCard, removePurchase, clearPurchases }}>
    {children}
  </Context.Provider>;
}

export function usePurchases() {
  return useContext(Context);
}
