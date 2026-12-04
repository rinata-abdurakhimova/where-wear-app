'use client';

import { useId } from 'react';
import { localizedCountries, countryCode, countryInputMessage } from '../lib/account-fields';
import { useInterface } from '../lib/interface-provider';

export default function CountryInput({ onChange, ...props }) {
  const { locale, t } = useInterface();
  const listId = useId();

  return (
    <>
      <input name="country" autoComplete="country-name" list={listId} maxLength={100} required
        onChange={(event) => {
          const { value } = event.currentTarget;
          event.currentTarget.setCustomValidity(value && !countryCode(value, locale)
            ? t(countryInputMessage) : '');
          onChange?.(event);
        }} {...props} />
      <datalist id={listId}>
        {localizedCountries(locale).map(([code, name]) => <option value={name} key={code} />)}
      </datalist>
    </>
  );
}
