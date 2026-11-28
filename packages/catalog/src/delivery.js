/**
 * Resolves delivery for one variant using the most specific documented rule:
 * variant, then product, then store. Missing records, restricted coverage,
 * and confirmation without evidence all resolve to unknown.
 *
 * Returns { status, evidence, scope, level } where level is the record level
 * that decided the outcome ("variant", "product", "store", or null).
 */
export function resolveDelivery(country, variant, product, store) {
  const levels = [['variant', variant], ['product', product], ['store', store]];
  for (const [level, record] of levels) {
    const rule = record?.deliveryByCountry?.[country];
    if (rule === undefined) continue;
    if (rule.scope !== 'country') return { ...rule, status: 'unknown', level };
    if (rule.status === 'confirmed' && !rule.evidence) {
      return { ...rule, status: 'unknown', level };
    }
    return { ...rule, level };
  }
  return { status: 'unknown', evidence: null, scope: 'country', level: null };
}
