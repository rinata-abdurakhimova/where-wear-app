import SearchWorkspace from '../SearchWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Search catalog — WhereWear' };

export default function SearchCatalog() {
  return (
    <main className={`${styles.page} ${styles.widePage}`}>
      <h1>Search catalog</h1>
      <SearchWorkspace />
    </main>
  );
}
