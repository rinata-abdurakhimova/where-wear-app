import SearchWorkspace from '../SearchWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Search catalog — WhereWear' };

export default function SearchCatalog() {
  return (
    <main className={styles.page}>
      <h1>Search catalog</h1>
      <p className={styles.intro}>Find items that match your filters and ship to your destination.</p>
      <SearchWorkspace />
    </main>
  );
}
