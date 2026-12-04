'use client';

import { useInterface } from '../../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { readBudget } from '../../lib/account-fields';
import { formatPrice } from '../../lib/format';
import { searchMatches } from '../../lib/search-client';
import FrogOriginTooltip from '../../app/FrogOriginTooltip';
import SearchFrogArt from './SearchFrogArt';
import { affordableMatches, extraMatches, higherBudgetSearch } from './search-budget';
import styles from './SearchBudgetFrog.module.scss';

const preferenceKey = 'wherewear.search-budget-frog';

export default function SearchBudgetFrog({ children, response, request, budget, currency }) {
  const { t } = useInterface();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(preferenceKey) === 'on');
    } catch {
      // The switch remains usable when browser storage is unavailable.
    }
  }, []);

  function toggle(event) {
    const checked = event.target.checked;
    setEnabled(checked);
    try {
      localStorage.setItem(preferenceKey, checked ? 'on' : 'off');
    } catch {
      // The current view keeps its selection.
    }
  }

  const maximum = request?.requirements.maxPriceMinor;
  let matchesCurrentBudget = false;
  try {
    matchesCurrentBudget = request?.currency === currency && readBudget(budget.trim()) === maximum;
  } catch {
    // An incomplete amount is handled by the search form on submit.
  }

  return (
    <div className={styles.field}>
      {children}
      <label className={styles.toggle}><input type="checkbox" checked={enabled} onChange={toggle} /> {' ' + t('Search budget frog')}</label>
      {enabled && <Reaction response={matchesCurrentBudget ? response : null}
        request={matchesCurrentBudget ? request : null} currency={currency} />}
    </div>
  );
}

function Reaction({ response, request, currency }) {
  const { locale, t } = useInterface();
  const [result, setResult] = useState(null);
  const controller = useRef(null);
  const probe = result && result.response === response && !result.signal?.aborted ? result : null;
  const maximum = request?.requirements.maxPriceMinor;
  const increased = higherBudgetSearch(request);
  const amounts = affordableMatches(response, currency, maximum).map(({ amount }) => amount);
  const cheapest = amounts.length ? Math.min(...amounts) : null;
  const savings = cheapest === null ? 0 : maximum - cheapest;
  const pose = probe?.count > 0 ? 'calculator' : savings > 0 ? 'celebrate' : 'idle';

  useEffect(() => () => controller.current?.abort(), [response]);

  async function checkHigherLimit() {
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setResult({ response, busy: true, signal: pending.signal });
    try {
      const candidate = await searchMatches(increased, { signal: pending.signal });
      if (!pending.signal.aborted) setResult({ response, count: extraMatches(response, candidate, maximum,
        increased.requirements.maxPriceMinor, currency), issue: candidate.publicSearchIssue });
    } catch (error) {
      if (!pending.signal.aborted) setResult({ response, error: error.message });
    }
  }

  return (
    <div className={styles.reaction} data-pose={pose}>
      <FrogOriginTooltip>
        {({ describedBy, label, language, reveal }) => (
          <button className={styles.frogButton} type="button" aria-label={label} lang={language}
            aria-describedby={describedBy} onClick={(event) => {
              event.currentTarget.focus();
              reveal();
            }}>
            <SearchFrogArt pose={pose} />
          </button>
        )}
      </FrogOriginTooltip>
      <div>
        <p className={styles.message} role="status">
          {probe?.busy ? t('Checking what another 100 UAH would find…')
            : probe?.count > 0 ? t(probe.count === 1 ? 'One hundred hryvnias. I’ll remember that. 1 new match.'
              : 'One hundred hryvnias. I’ll remember that. {count} new matches.', { count: probe.count })
            : probe?.count === 0 ? t(probe.issue) || t('No additional matches found for another 100 UAH.')
            : savings > 0 ? t('Found a match {amount} under your limit!', { amount: formatPrice(savings, currency, locale) })
            : response && cheapest !== null ? t('Found a match right at your limit.')
            : response && maximum !== undefined ? t('Your search price limit is set.')
            : t('Set a maximum price and run a search.')}
        </p>
        {probe?.error && <p role="alert">{t(probe.error)}</p>}
        {response && increased && <button className={styles.probe} type="button" onClick={checkHigherLimit}
          disabled={probe?.busy}>{t('Check +100 UAH')}</button>}
      </div>
    </div>
  );
}
