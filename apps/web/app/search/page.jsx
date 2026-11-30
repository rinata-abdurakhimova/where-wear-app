import SearchWorkspace from '../SearchWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Search catalog — WhereWear' };

export default function SearchCatalog() {
  return (
    <main className={styles.page}>
      <h1>Search catalog</h1>
      <p className={styles.intro}>Search for clothing with your filters and delivery destination.</p>
      <SearchWorkspace />
    </main>
  );
}
