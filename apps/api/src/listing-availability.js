const listedInStock = /^(?:in ?stock|limited availability|online only|є в наявності|в наявності|у наявності|в наличии|auf lager|sofort lieferbar|in stock online|dostępny|w magazynie)$/iu;
const listedUnavailable = /^(?:out of stock|sold out|not in stock|unavailable|discontinued|back ?order|pre[ -]?order|pre[ -]?sale|in store only|немає в наявності|немає у наявності|немає в продажу|відсутній|товар закінчився|немає|нет в наличии|nicht auf lager|nicht verfügbar|ausverkauft|brak w magazynie|niedostępny|wyprzedany)$/iu;

export function stockStatus(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return undefined;
  const status = value.trim().replace(/^https?:\/\/schema\.org\//iu, '').replace(/\s+/gu, ' ');
  if (listedInStock.test(status) || /^(?:LimitedAvailability|OnlineOnly)$/iu.test(status)) return true;
  if (listedUnavailable.test(status) || /^(?:OutOfStock|SoldOut|InStoreOnly|MadeToOrder|Reserved)$/iu.test(status)) return false;
}

// Google product snippets often place the availability label beside the price.
export function indexedStock(entry) {
  const statuses = [stockStatus(entry.availability), stockStatus(entry.inStock)];
  for (const value of [entry.snippet, entry.description]) {
    if (typeof value !== 'string') continue;
    for (const part of value.split(/[·|\n]|(?:\.{1,3}|…)\s+(?!\d)/u)) {
      statuses.push(stockStatus(part.trim().replace(/^(?:availability|наявність|доступність)\s*:\s*/iu, '').replace(/[.…]$/u, '')));
    }
  }
  return statuses.includes(false) ? false : statuses.includes(true) ? true : undefined;
}
