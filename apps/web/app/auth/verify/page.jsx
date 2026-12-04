import { getInterface } from '../../../lib/interface-server';
import Link from 'next/link';
import styles from '../../section.module.scss';
import accountStyles from '../../account/AccountWorkspace.module.scss';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('Verify your email — WhereWear'), referrer: 'no-referrer' };
}

export default async function VerifyEmail({ searchParams }) {
  const { t } = await getInterface();
  const { token_hash: tokenHash, type } = await searchParams;
  const recovery = type === 'recovery';
  const valid = typeof tokenHash === 'string' && tokenHash.length > 0 && tokenHash.length <= 256 &&
    ['email', 'signup', 'recovery'].includes(type);
  return (
    <main className={styles.page}>
      <h1>{recovery ? t('Reset your password') : t('Confirm your email')}</h1>
      {valid ? (
        <form className={accountStyles.panel} method="post" action="/auth/confirm">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <button className={accountStyles.primary}>{recovery ? t('Continue to password reset') : t('Confirm email')}</button>
        </form>
      ) : <p>{t('This link is incomplete.') + ' '} <Link href="/account">{t('Request a new email')}</Link>.</p>}
    </main>
  );
}
