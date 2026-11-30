import AccountWorkspace from './AccountWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Account — WhereWear' };

export default function Account() {
  return (
    <main className={styles.page}>
      <h1>Account</h1>
      <p className={styles.intro}>Your shopping preferences, favorite stores, and saved items. Changes are saved in this browser.</p>
      <AccountWorkspace />
    </main>
  );
}
