import Link from 'next/link';
import styles from '../../section.module.scss';
import accountStyles from '../../account/AccountWorkspace.module.scss';

export const metadata = { title: 'Verify your email — WhereWear', referrer: 'no-referrer' };

export default async function VerifyEmail({ searchParams }) {
  const { token_hash: tokenHash, type } = await searchParams;
  const recovery = type === 'recovery';
  const valid = typeof tokenHash === 'string' && tokenHash.length > 0 && tokenHash.length <= 256 &&
    ['email', 'signup', 'recovery'].includes(type);
  return (
    <main className={styles.page}>
      <h1>{recovery ? 'Reset your password' : 'Confirm your email'}</h1>
      {valid ? (
        <form className={accountStyles.panel} method="post" action="/auth/confirm">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <button className={accountStyles.primary}>{recovery ? 'Continue to password reset' : 'Confirm email'}</button>
        </form>
      ) : <p>This link is incomplete. <Link href="/account">Request a new email</Link>.</p>}
    </main>
  );
}
