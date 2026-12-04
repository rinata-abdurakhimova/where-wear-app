'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from './FrogOriginTooltip.module.scss';

const copy = {
  uk: {
    label: 'Чому жаба?',
    intro: 'В Україні кажуть ',
    ending: ', коли шкода витрачати гроші. У WhereWear ця жаба допомагає тобі вкластися в бюджет.',
  },
  en: {
    label: 'Why a frog?',
    intro: 'In Ukraine, we say ',
    ending: ' (“the frog is choking me”) when it’s hard to part with money. Our frog helps you stay on budget.',
  },
  de: {
    label: 'Warum ein Frosch?',
    intro: 'In der Ukraine sagt man ',
    ending: ' („der Frosch würgt mich“), wenn man sich nur ungern von seinem Geld trennt. Unser Frosch hilft dir, dein Budget im Blick zu behalten.',
  },
  pl: {
    label: 'Dlaczego żaba?',
    intro: 'W Ukrainie mówi się ',
    ending: ' („żaba mnie dusi”), gdy żal wydawać pieniądze. Nasza żaba pomaga trzymać się budżetu.',
  },
};

export default function FrogOriginTooltip({ children }) {
  const id = useId();
  const anchor = useRef(null);
  const tooltip = useRef(null);
  const [language, setLanguage] = useState('en');
  const [dismissed, setDismissed] = useState(false);
  const [placement, setPlacement] = useState({ left: 0, below: false });
  const { label, intro, ending } = copy[language];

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
    function readLanguage() {
      const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
      setLanguage(languages.map((locale) => locale?.toLowerCase().split('-')[0])
        .find((locale) => Object.hasOwn(copy, locale)) ?? 'en');
    }
    function onEscape(event) {
      if (event.key === 'Escape') setDismissed(true);
    }

    readLanguage();
    window.addEventListener('languagechange', readLanguage);
    window.addEventListener('keydown', onEscape);
    window.addEventListener('resize', positionTooltip);
    return () => {
      window.removeEventListener('languagechange', readLanguage);
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('resize', positionTooltip);
    };
  }, [positionTooltip]);

  useEffect(positionTooltip, [language, positionTooltip]);

  function reveal() {
    positionTooltip();
    setDismissed(false);
  }

  return (
    <span ref={anchor} className={styles.anchor} data-dismissed={dismissed} onPointerEnter={reveal} onFocus={reveal}>
      {children({ describedBy: id, label, language, reveal, dismiss: () => setDismissed(true) })}
      <span ref={tooltip} role="tooltip" id={id} lang={language} className={styles.tooltip}
        data-below={placement.below} style={{ left: placement.left }}>
        <span className={styles.bubble}>{intro}<span lang="uk">«жаба душить»</span>{ending}</span>
      </span>
    </span>
  );
}
