import Link from 'next/link';
import { getInterface } from '../lib/interface-server';
import styles from './section.module.scss';

export default async function NotFound() {
  const { t } = await getInterface();
  return (
    <main className={styles.page}>
      <h1>{t('Page not found')}</h1>
      <Link href="/">{t('Return to WhereWear')}</Link>
    </main>
  );
}
