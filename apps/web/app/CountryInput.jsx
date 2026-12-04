'use client';

import { useId } from 'react';
import { countries, countryCode, countryInputMessage } from '../lib/account-fields';

export default function CountryInput({ onChange, ...props }) {
  const listId = useId();

  return (
    <>
      <input name="country" autoComplete="country-name" list={listId} maxLength={100} required
        onChange={(event) => {
          const { value } = event.currentTarget;
          event.currentTarget.setCustomValidity(value && !countryCode(value)
            ? countryInputMessage : '');
          onChange?.(event);
        }} {...props} />
      <datalist id={listId}>
        {countries.map(([code, name]) => <option value={name} key={code} />)}
      </datalist>
    </>
  );
}
