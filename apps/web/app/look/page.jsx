import LookWorkspace from './LookWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Shop the Look — WhereWear' };

export default function ShopTheLook() {
  return (
    <main className={`${styles.page} ${styles.widePage}`}>
      <h1>Shop the Look</h1>
      <p className={styles.intro}>Upload an outfit photo and find similar products for each piece.</p>
      <LookWorkspace />
    </main>
  );
}
