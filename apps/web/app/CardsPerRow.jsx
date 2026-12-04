'use client';

import { useInterface } from '../lib/interface-provider';
import { useEffect, useState } from 'react';
import styles from './CardsPerRow.module.scss';

export function useCardColumns(containerRef) {
  const [preferredColumns, setPreferredColumns] = useState(2);
  const [maxColumns, setMaxColumns] = useState(1);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      setMaxColumns(width >= 960 ? 3 : width >= 580 ? 2 : 1);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  return { columns: Math.min(preferredColumns, maxColumns), maxColumns, onChange: setPreferredColumns };
}

export default function CardsPerRow({ columns, maxColumns, onChange }) {
  const { t } = useInterface();
  if (maxColumns === 1) return <span className={styles.single}>{t('1 card per row')}</span>;

  return (
    <div className={styles.control} role="group" aria-label={t('Cards per row')}>
      <span aria-hidden="true">{t('Cards per row')}</span>
      <div className={styles.options}>
        {[1, 2, 3].slice(0, maxColumns).map((value) => (
          <button type="button" key={value} aria-pressed={columns === value}
            aria-label={t(value === 1 ? '1 card per row' : '{count} cards per row', { count: value })} onClick={() => onChange(value)}>
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}
