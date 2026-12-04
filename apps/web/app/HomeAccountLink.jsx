'use client';

import Link from 'next/link';
import { useAccount } from '../lib/account-provider';
import styles from './page.module.scss';

export default function HomeAccountLink() {
  const account = useAccount();
  if (!account?.configured || account.user) return null;

  return (
    <p className={styles.accountPrompt}>
      <Link href="/account?mode=sign-up">Create an account</Link> to save favorites and build your wardrobe.
    </p>
  );
}
