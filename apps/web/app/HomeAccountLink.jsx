'use client';

import { useInterface } from '../lib/interface-provider';
import Link from 'next/link';
import { useAccount } from '../lib/account-provider';
import styles from './page.module.scss';

export default function HomeAccountLink() {
  const { t } = useInterface();
  const account = useAccount();
  if (!account?.configured || account.user) return null;

  return (
    <p className={styles.accountPrompt}>
      <Link href="/account?mode=sign-up">{t('Create an account')}</Link> {' ' + t('to save favorites and build your wardrobe.')}
    </p>
  );
}
