const normalize = (value) => String(value ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, '');
const destinationLabel = ({ country, city, postalCode }) =>
  city || postalCode || new Intl.DisplayNames('en', { type: 'region' }).of(country);

function postalMatch(rule, value) {
  const expected = normalize(rule);
  const actual = normalize(value);
  if (!actual) return false;
  if (/^\d+-\d+$/.test(expected) && /^\d+$/.test(actual)) {
    const [start, end] = expected.split('-');
    return actual.length === start.length && start.length === end.length &&
      actual >= start && actual <= end;
  }
  return expected.endsWith('*') ? actual.startsWith(expected.slice(0, -1)) : expected === actual;
}

export function checkDelivery(rules = [], destination) {
  const { country, city, postalCode } = destination;
  const label = destinationLabel(destination);
  const applicable = rules.filter((rule) => rule.country === country &&
    (!rule.city || (city && normalize(rule.city) === normalize(city))) &&
    (!rule.postalCode || postalMatch(rule.postalCode, postalCode)) &&
    !rule.otherRestriction);
  const local = applicable.filter((rule) => rule.city || rule.postalCode);
  const evidence = local.length ? local : applicable;
  const denied = evidence.some((rule) => rule.unavailable);
  const allowed = evidence.some((rule) => !rule.unavailable);
  if (denied && !allowed) return { status: 'unavailable', label };
  if (allowed && !denied) {
    return { status: !local.length && (city || postalCode) ? 'country-only' : 'confirmed', label, country };
  }
  const needsPostalCode = !postalCode && rules.some((rule) => rule.country === country && rule.postalCode);
  return { status: 'unknown', label, needsPostalCode };
}
