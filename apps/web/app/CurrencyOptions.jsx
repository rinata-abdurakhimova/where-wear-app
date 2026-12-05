import { currencies } from '../lib/account-fields';
import { useInterface } from '../lib/interface-provider';

export default function CurrencyOptions() {
  const { locale } = useInterface();
  const names = new Intl.DisplayNames(locale, { type: 'currency', fallback: 'none' });
  return currencies.map((code) => {
    const name = names.of(code);
    return <option key={code} value={code}>{name ? code + ' · ' + name : code}</option>;
  });
}
