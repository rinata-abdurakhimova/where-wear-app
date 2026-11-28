import styles from '../section.module.scss';

export const metadata = { title: 'Account — WhereWear' };

export default function Account() {
  return (
    <main className={styles.page}>
      <h1>Account</h1>
      <p className={styles.intro}>You’re browsing the demo as a guest.</p>
    </main>
  );
}
