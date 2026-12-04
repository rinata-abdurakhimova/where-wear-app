'use client';

import { useInterface } from '../../../lib/interface-provider';
import Link from 'next/link';
import { useState } from 'react';
import { accountRequest, useAccount } from '../../../lib/account-provider';
import { AccountLoading } from '../../AccountAccess';
import styles from '../AccountWorkspace.module.scss';

export default function ResetPassword() {
  const { t } = useInterface();
  const account = useAccount();
  const [state, setState] = useState({});
  if (!account) return <AccountLoading />;
  if (!account.user) return <p>{t('Open the link in your reset email or') + ' '} <Link href="/account">{t('request a new link')}</Link>.</p>;

  async function reset(event) {
    event.preventDefault();
    const { value: password } = event.currentTarget.elements.namedItem('password');
    setState({ busy: true });
    try {
      await accountRequest('auth/password', 'POST', { password });
      setState({ done: true });
    } catch (error) {
      setState({ error: error.message });
    }
  }

  if (state.done) return <p role="status">{t('Password updated.') + ' '} <Link href="/account">{t('Go to your account')}</Link></p>;
  return (
    <form className={styles.panel} onSubmit={reset}>
      <label>{t('New password')}
        <input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </label>
      <button className={styles.primary} disabled={state.busy}>{t('Update password')}</button>
      {state.error && <p role="alert">{t(state.error)}</p>}
    </form>
  );
}
