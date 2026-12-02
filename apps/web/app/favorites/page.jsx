import FavoritesWorkspace from './FavoritesWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'My favorites — WhereWear' };

export default function FavoritesPage() {
  return (
    <main className={styles.page}>
      <h1>My favorites</h1>
      <FavoritesWorkspace />
    </main>
  );
}
