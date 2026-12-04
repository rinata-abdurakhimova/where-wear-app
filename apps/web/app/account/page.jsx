import AccountWorkspace from './AccountWorkspace';
import styles from '../section.module.scss';

export const metadata = { title: 'Account — WhereWear' };

export default async function Account({ searchParams }) {
  const { auth, mode } = await searchParams;
  const expired = auth === 'expired';
  return (
    <main className={styles.page}>
      <h1>Account</h1>
      {expired && <p role="alert">This email link is invalid or has expired. Sign in if you already confirmed your email, or request a new email below.</p>}
      <AccountWorkspace initialAuthMode={!expired && mode === 'sign-up' ? 'sign-up' : 'sign-in'} />
    </main>
  );
}
