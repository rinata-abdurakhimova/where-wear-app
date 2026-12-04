'use client';

import { useInterface } from '../lib/interface-provider';
import { Menu, UserRound, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import styles from './Header.module.scss';

export default function Header() {
  const { t } = useInterface();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuToggle = useRef(null);
  const closeMenu = () => setOpen(false);

  function closeOnEscape(event) {
    if (event.key !== 'Escape' || !open || !menuToggle.current?.getClientRects().length) return;
    event.preventDefault();
    closeMenu();
    menuToggle.current.focus();
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner} onKeyDown={closeOnEscape}>
        <Link href="/" className={styles.logo} aria-label={t('WhereWear home')}
          aria-current={pathname === '/' ? 'page' : undefined} onNavigate={closeMenu}>
          <Image src="/wherewear-logo.svg" alt="" width={61} height={44} unoptimized />
          <p className={styles.logoText}>WhereWear</p>
        </Link>
        <button ref={menuToggle} type="button" className={styles.menuToggle}
          aria-label={open ? t('Close navigation') : t('Open navigation')} aria-expanded={open} aria-controls="main-navigation"
          onClick={() => setOpen((current) => !current)}>
          {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
        </button>
        <nav id="main-navigation" className={styles.nav} aria-label={t('Main navigation')} data-open={open}>
          <Link href="/search" className={styles.link} aria-current={pathname === '/search' ? 'page' : undefined} onNavigate={closeMenu}>
            {t('Search catalog')}
          </Link>
          <Link href="/look" className={styles.link} aria-current={pathname === '/look' ? 'page' : undefined} onNavigate={closeMenu}>
            {t('Shop the Look')}
          </Link>
          <div className={styles.accountLinks}>
            <Link href="/favorites" className={styles.link}
              aria-current={pathname === '/favorites' ? 'page' : undefined} onNavigate={closeMenu}>{t('My favorites')}</Link>
            <Link href="/account#my-purchases" className={styles.link} onNavigate={closeMenu}>{t('My Purchases')}</Link>
            <Link href="/account" className={`${styles.link} ${styles.account}`}
              aria-current={pathname === '/account' || pathname?.startsWith('/account/') ? 'page' : undefined} onNavigate={closeMenu}>
              <UserRound size={17} strokeWidth={1.5} aria-hidden />
              {t('Account')}
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
