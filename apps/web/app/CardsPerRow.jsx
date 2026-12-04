'use client';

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
  if (maxColumns === 1) return <span className={styles.single}>1 card per row</span>;

  return (
    <div className={styles.control} role="group" aria-label="Cards per row">
      <span aria-hidden="true">Cards per row</span>
      <div className={styles.options}>
        {[1, 2, 3].slice(0, maxColumns).map((value) => (
          <button type="button" key={value} aria-pressed={columns === value}
            aria-label={`${value} ${value === 1 ? 'card' : 'cards'} per row`} onClick={() => onChange(value)}>
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}
