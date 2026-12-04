import { useEffect, useState } from 'react';

export function useDeliveryChecks(responses) {
  const keys = [...new Set(responses.map((response) => response?.deliveryCheckId).filter(Boolean))].join(',');
  const [checks, setChecks] = useState(() => new Map());

  useEffect(() => {
    if (!keys) return;
    const ids = keys.split(',');
    const controller = new AbortController();
    const timers = new Map();
    const deadline = Date.now() + 70_000;
    let active = true;
    setChecks((current) => new Map(ids.filter((id) => current.has(id)).map((id) => [id, current.get(id)])));

    function save(id, update) {
      if (active) setChecks((current) => new Map(current).set(id, update(current.get(id))));
    }

    async function poll(id) {
      try {
        const response = await fetch('/api/delivery-checks/' + encodeURIComponent(id), {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)])
        });
        if (response.status === 404) {
          save(id, (previous) => ({ ...previous, done: true }));
          return;
        }
        if (!response.ok) throw new Error('Delivery verification unavailable');
        const result = await response.json();
        save(id, () => ({ done: result.done, evidence: new Map(result.updates) }));
        if (result.done) return;
      } catch {
        if (!active) return;
      }
      if (!active) return;
      if (Date.now() < deadline) timers.set(id, window.setTimeout(() => poll(id), 1_500));
      else save(id, (previous) => ({ ...previous, done: true }));
    }

    for (const id of ids) void poll(id);
    return () => {
      active = false;
      controller.abort();
      for (const timer of timers.values()) window.clearTimeout(timer);
    };
  }, [keys]);

  return function withDelivery(response) {
    if (!response?.deliveryCheckId) return response;
    const check = checks.get(response.deliveryCheckId);
    function update(listing) {
      const key = listing.id ?? listing.url;
      const evidence = check?.evidence?.get(key);
      const pending = !check?.done && !check?.evidence?.has(key);
      if (!evidence && listing.delivery?.scope === 'feed') return listing;
      return {
        ...listing,
        delivery: evidence ?? null,
        deliveryCountry: evidence?.status === 'confirmed' ? response.country : null,
        deliveryPending: pending,
        unconfirmedFields: evidence?.status === 'confirmed' || evidence?.status === 'unavailable'
          ? listing.unconfirmedFields?.filter((field) => field !== 'delivery') : listing.unconfirmedFields,
      };
    }
    return {
      ...response,
      discovery: response.discovery.map(update),
      unconfirmed: (response.unconfirmed ?? []).map(update),
      similar: (response.similar ?? []).map(update)
    };
  };
}
