const names = {
  sparkle: ['sparkl', 'glitter', 'sequin', 'rhinestone', 'блискіт', 'паєтк', 'пайєтк', 'страз', 'glitzer', 'pailletten', 'strass', 'cekin', 'brokat', 'cyrkoni'],
  glitter: ['glitter', 'блискіт', 'glitzer', 'brokat'],
  sequins: ['sequin', 'паєтк', 'пайєтк', 'pailletten', 'cekin'],
  rhinestones: ['rhinestone', 'страз', 'strass', 'cyrkoni'],
  embroidery: ['embroider', 'вишив', 'stickerei', 'haft'],
};

export function featureTerms(feature) {
  return Object.hasOwn(names, feature) ? names[feature] : [feature];
}

export function hasFeature(text, feature) {
  const aliases = featureTerms(feature).map((term) => term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'));
  const endings = Object.hasOwn(names, feature) ? '\\p{L}*' : '';
  const pattern = new RegExp('(?:^|[^\\p{L}])(?:' + aliases.join('|') + ')' + endings + '(?!\\p{L})', 'giu');
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(0, match.index).trimEnd();
    if (!/(?:^|[^\p{L}])(?:without|no|без|ohne)(?:\s+[\p{L}-]+){0,2}$/iu.test(before)) return true;
  }
  return false;
}

export function searchFeatures(query, reviewed = []) {
  // Preserve specific reviewed decoration, even when the raw wording is broad.
  if (reviewed.some((feature) => ['sparkle', 'glitter', 'sequins', 'rhinestones'].includes(feature))) return reviewed;
  if (/\bprefer\b|бажано|по можливості/iu.test(query)) return reviewed;
  return hasFeature(query, 'sparkle') ? [...reviewed, 'sparkle'] : reviewed;
}
