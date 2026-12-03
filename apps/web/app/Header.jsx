'use client';

import { UserRound } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Header.module.scss';

export default function Header() {
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.logo} aria-label="WhereWear home"
          aria-current={pathname === '/' ? 'page' : undefined}>
          <Image src="/wherewear-logo.svg" alt="" width={61} height={44} unoptimized />
          <p className={styles.logoText}>WhereWear</p>
        </Link>
        <nav className={styles.nav} aria-label="Main navigation">
          <Link href="/search" className={styles.link} aria-current={pathname === '/search' ? 'page' : undefined}>
            Search catalog
          </Link>
          <Link href="/look" className={styles.link} aria-current={pathname === '/look' ? 'page' : undefined}>
            Shop the Look
          </Link>
          <div className={styles.accountLinks}>
            <Link href="/favorites" className={styles.link}
              aria-current={pathname === '/favorites' ? 'page' : undefined}>My favorites</Link>
            <Link href="/account" className={`${styles.link} ${styles.account}`}
              aria-current={pathname === '/account' || pathname?.startsWith('/account/') ? 'page' : undefined}>
              <UserRound size={17} strokeWidth={1.5} aria-hidden />
              Account
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
