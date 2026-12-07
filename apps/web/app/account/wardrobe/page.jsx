import { getInterface } from '../../../lib/interface-server';
import Link from 'next/link';
import styles from '../../section.module.scss';
import WardrobeWorkspace from './WardrobeWorkspace';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('Wardrobe — WhereWear') };
}

export default async function WardrobePage() {
  const { t } = await getInterface();
  return (
    <main className={styles.page}>
      <Link href="/account">{t('Account')}</Link>
      <h1>{t('Wardrobe')}</h1>
      <WardrobeWorkspace usesGemini={process.env.RENDER === 'true'} />
    </main>
  );
}
