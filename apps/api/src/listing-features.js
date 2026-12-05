export const denimCuts = new Set(['baggy', 'wide leg', 'relaxed fit', 'straight leg', 'skinny', 'slim fit', 'flared', 'tapered']);

const names = {
  sparkle: ['sparkl', 'glitter', 'sequin', 'rhinestone', 'блискіт', 'паєтк', 'пайєтк', 'пайетк', 'блестк', 'блёстк',
    'страз', 'декоративні камінц', 'кристал', 'блискуч', 'діамант', 'crystal', 'diamanté', 'rhinestone embellished', 'декоративними камінц', 'glitzer', 'pailletten', 'strass', 'cekin', 'brokat', 'cyrkoni'],
  glitter: ['glitter', 'блискіт', 'glitzer', 'brokat'],
  sequins: ['sequin', 'паєтк', 'пайєтк', 'pailletten', 'cekin'],
  rhinestones: ['rhinestone', 'страз', 'strass', 'cyrkoni'],
  embroidery: ['embroider', 'вишив', 'stickerei', 'haft'],
  'high-waist': ['high-waist', 'high waist', 'high-rise', 'high rise', 'wysoki stan', 'wysokim stanem', 'wysoką talią'],
};

export const sleevePatterns = {
  sleeveless: /sleeveless|tank[ -]tops?|without sleeves|no sleeves|без рукавів|без рукавов|ärmellos|bez rękawów|майк[аиуою]/iu,
  'short sleeves': /short[ -]sleeves?|коротк\p{L}*\s+рукав\p{L}*|kurzarm|krótki rękaw/iu,
  'long sleeves': /long[ -]sleeves?|довг\p{L}*\s+рукав|длинн\p{L}*\s+рукав|langarm|długi rękaw/iu,
};
export const sleeveLengths = Object.keys(sleevePatterns);

const refinementEvidence = {
  striped: { yes: /striped|stripes|у смужку|в смужку|смужк\p{L}*|полоск\p{L}*|gestreift|w paski/iu,
    no: /\b(?:plain|solid color|unpatterned)\b|однотон\p{L}*/iu },
  unpatterned: { yes: /\b(?:plain|solid color|unpatterned|no print|without (?:a )?print)\b|однотон\p{L}*|без (?:принт|візерунк)\p{L}*/iu,
    no: /\b(?:striped|stripes|floral|printed|graphic print|patterned)\b|(?:^|[^\p{L}])(?:з|із|с) (?:принт|візерунк)\p{L}*|[ув] смужку/iu },
};

export function refinementFeatureStatus(text, feature) {
  if (Object.hasOwn(sleevePatterns, feature)) {
    const matching = sleeveLengths.filter((length) => sleevePatterns[length].test(text));
    return matching.length === 1 ? matching[0] === feature : null;
  }
  if (!Object.hasOwn(refinementEvidence, feature)) return featureStatus(text, feature);
  const evidence = refinementEvidence[feature];
  const positive = evidence.yes.test(text);
  const negative = evidence.no.test(text.replace(/(?:without (?:a )?|no )print/giu, ''));
  return positive === negative ? null : positive;
}

export function featureTerms(feature) {
  return Object.hasOwn(names, feature) ? names[feature] : [feature];
}

export function featureStatus(text, feature) {
  const aliases = featureTerms(feature).map((term) => term.replace(/[\\^$*+?.()|[\]{}]/g, '\\$&'));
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
