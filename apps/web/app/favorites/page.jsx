import { getInterface } from '../../lib/interface-server';
import FavoritesWorkspace from './FavoritesWorkspace';
import styles from '../section.module.scss';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('My favorites — WhereWear') };
}

export default async function FavoritesPage() {
  const { t } = await getInterface();
  return (
    <main className={styles.page}>
      <h1>{t('My favorites')}</h1>
      <FavoritesWorkspace />
    </main>
  );
}
