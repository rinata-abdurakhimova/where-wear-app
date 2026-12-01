const names = {
  sparkle: ['sparkl', 'glitter', 'sequin', 'rhinestone', 'блискіт', 'паєтк', 'пайєтк', 'пайетк', 'блестк', 'блёстк',
    'страз', 'декоративні камінц', 'декоративними камінц', 'glitzer', 'pailletten', 'strass', 'cekin', 'brokat', 'cyrkoni'],
  glitter: ['glitter', 'блискіт', 'glitzer', 'brokat'],
  sequins: ['sequin', 'паєтк', 'пайєтк', 'pailletten', 'cekin'],
  rhinestones: ['rhinestone', 'страз', 'strass', 'cyrkoni'],
  embroidery: ['embroider', 'вишив', 'stickerei', 'haft'],
};

export function featureTerms(feature) {
  return Object.hasOwn(names, feature) ? names[feature] : [feature];
}

export function featureStatus(text, feature) {
  const aliases = featureTerms(feature).map((term) => term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'));
  const endings = Object.hasOwn(names, feature) ? '\\p{L}*' : '';
  const pattern = new RegExp('(?:^|[^\\p{L}])(?:' + aliases.join('|') + ')' + endings + '(?!\\p{L})', 'giu');
  let explicitlyAbsent = false;
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(0, match.index).trimEnd();
    if (!/(?:^|[^\p{L}])(?:without|no|без|ohne)(?:\s+[\p{L}-]+){0,2}$/iu.test(before)) return true;
    explicitlyAbsent = true;
  }
  return explicitlyAbsent ? false : null;
}

export function hasFeature(text, feature) {
  return featureStatus(text, feature) === true;
}

export function searchFeatures(query, reviewed = []) {
  if (/\b(?:prefer|preferably|ideally)\b|бажано|по можливості|за можливості/iu.test(query)) return reviewed;
  const decorations = ['glitter', 'sequins', 'rhinestones'];
  const inferred = reviewed.some((feature) => feature === 'sparkle' || decorations.includes(feature)) ? []
    : decorations.filter((feature) => hasFeature(query, feature) && (feature !== 'glitter' || /\bglitter\w*\b/iu.test(query)));
  if (!inferred.length && !reviewed.some((feature) => feature === 'sparkle' || decorations.includes(feature)) &&
      hasFeature(query, 'sparkle')) inferred.push('sparkle');
  if (hasFeature(query, 'embroidery')) inferred.push('embroidery');
  return [...new Set([...reviewed, ...inferred])].slice(0, 5);
}
