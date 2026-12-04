'use client';

import { useInterface } from '../lib/interface-provider';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from './FrogOriginTooltip.module.scss';

export default function FrogOriginTooltip({ children }) {
  const { t, locale } = useInterface();
  const id = useId();
  const anchor = useRef(null);
  const tooltip = useRef(null);
  const [dismissed, setDismissed] = useState(false);
  const [placement, setPlacement] = useState({ left: 0, below: false });
  const ukrainian = locale === 'uk' || locale.startsWith('uk-');
  const label = ukrainian ? 'Чому жаба?' : t('Why a frog?');
  const origin = ukrainian
    ? 'В Україні кажуть {idiom}, коли шкода витрачати гроші. У WhereWear ця жаба допомагає тобі вкластися в бюджет.'
    : t('In Ukraine, we say {idiom} (“the frog is choking me”) when it’s hard to part with money. Our frog helps you stay on budget.');
  const [intro, ending] = origin.split('{idiom}');

  const positionTooltip = useCallback(() => {
    if (!anchor.current || !tooltip.current) return;
    const { left, top, bottom } = anchor.current.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = tooltip.current;
    const edge = 12;
    const aligned = Math.max(edge, Math.min(left, document.documentElement.clientWidth - offsetWidth - edge));
    const below = top < offsetHeight + edge && window.innerHeight - bottom > top;
    setPlacement((current) => current.left === aligned - left && current.below === below
      ? current : { left: aligned - left, below });
  }, []);

  useEffect(() => {
    function onEscape(event) {
      if (event.key === 'Escape') setDismissed(true);
    }

    window.addEventListener('keydown', onEscape);
    window.addEventListener('resize', positionTooltip);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('resize', positionTooltip);
    };
  }, [positionTooltip]);

  useEffect(positionTooltip, [locale, positionTooltip]);

  function reveal() {
    positionTooltip();
    setDismissed(false);
  }

  return (
    <span ref={anchor} className={styles.anchor} data-dismissed={dismissed} onPointerEnter={reveal} onFocus={reveal}>
      {children({ describedBy: id, label, language: locale, reveal, dismiss: () => setDismissed(true) })}
      <span ref={tooltip} role="tooltip" id={id} className={styles.tooltip}
        data-below={placement.below} style={{ left: placement.left }}>
        <span className={styles.bubble}>{intro}<span lang="uk">«жаба душить»</span>{ending}</span>
      </span>
    </span>
  );
}
