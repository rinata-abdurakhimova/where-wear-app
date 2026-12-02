const audienceTerms = {
  women: /(?:wom[ae]n(?:'s|’s|s)?|female|ladies|жіноч\p{L}*|женск\p{L}*|zhinoch\p{L}*|damen|damsk\p{L}*|kobiet\p{L}*)/iu,
  men: /(?:m[ae]n(?:'s|’s|s)?|male|чоловіч\p{L}*|мужск\p{L}*|cholovich\p{L}*|herren|męsk\p{L}*)/iu,
  kids: /(?:kids?|children(?:'s|’s)?|boys?|girls?|junior|дитяч\p{L}*|детск\p{L}*|kinder|dzieci\p{L}*)/iu,
  unisex: /(?:unisex|унісекс|унисекс)/iu
};
const audiencePatterns = Object.entries(audienceTerms).map(([key, pattern]) =>
  [key, new RegExp(`(?:^|[^\\p{L}])${pattern.source}(?!\\p{L})`, 'iu')]);

export function listingAudience(...sources) {
  for (const source of sources) {
    if (typeof source !== 'string') continue;
    const audience = audiencePatterns.filter(([, pattern]) => pattern.test(source));
    if (audience.some(([key]) => key === 'kids')) return 'kids';
    if (audience.some(([key]) => key === 'unisex')) return 'unisex';
    if (audience.length === 1) return audience[0][0];
    if (audience.length > 1) return null;
  }
  return null;
}

export function audienceKeyword(audience, country) {
  if (audience === 'kids') return ({ UA: 'дитячий', DE: 'Kinder', PL: 'dziecięce' })[country] ?? 'kids';
  if (audience === 'unisex') return country === 'UA' ? 'унісекс' : 'unisex';
  const terms = { UA: ['чоловічий', 'жіночий'], DE: ['Herren', 'Damen'], PL: ['męskie', 'damskie'] };
  return audience && (terms[country] ?? ["men's", "women's"])[audience === 'men' ? 0 : 1];
}
