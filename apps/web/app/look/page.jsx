import { getInterface } from '../../lib/interface-server';
import LookWorkspace from './LookWorkspace';
import styles from '../section.module.scss';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('Shop the Look — WhereWear') };
}

export default async function ShopTheLook() {
  const { t } = await getInterface();
  return (
    <main className={`${styles.page} ${styles.widePage}`}>
      <h1>{t('Shop the Look')}</h1>
      <p className={styles.intro}>{t('Upload an outfit photo and find similar products for each piece.')}</p>
      <LookWorkspace />
    </main>
  );
}
