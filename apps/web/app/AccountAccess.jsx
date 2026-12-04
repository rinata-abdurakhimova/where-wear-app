'use client';

import { useEffect, useState } from 'react';
import { accountRequest, useAccount, useAccountActions } from '../lib/account-provider';
import styles from './account/AccountWorkspace.module.scss';

const titles = {
  'sign-in': 'Sign in', 'sign-up': 'Create an account', forgot: 'Reset your password',
  'resend-confirmation': 'Resend confirmation email',
};
const buttons = {
  'sign-in': 'Sign in', 'sign-up': 'Create account', forgot: 'Send reset link',
  'resend-confirmation': 'Send a new confirmation email',
};

export function AccountLoading() {
  return <p className={styles.hint} role="status">Loading your account…</p>;
}

export function AuthForm({ initialMode = 'sign-in', onSignedIn = () => {} }) {
  const { account, refresh } = useAccountActions();
  const [mode, setMode] = useState(initialMode);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [email, setEmail] = useState('');

  function changeMode(next) {
    setMode(next);
    setFeedback(null);
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFeedback(null);
    try {
      const result = await accountRequest('auth/' + mode, 'POST', { email, password: form.get('password') });
      if (result.signedIn) {
        const next = await refresh();
        if (!next.user) throw new Error('Sign-in could not be completed. Try again.');
        onSignedIn(next.user);
        return;
      }
      setFeedback({ message: result.message, confirmation: mode === 'sign-up' });
    } catch (error) {
      setFeedback({ message: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  if (account?.configured === false) return <p role="status">Accounts are unavailable on this site.</p>;
  return (
    <div className={styles.auth}>
      <h2>{titles[mode]}</h2>
      {account?.error && <p role="alert">{account.error}</p>}
      <form onSubmit={submit}>
        <label>Email
          <input name="email" type="email" autoComplete="email" required maxLength={254} value={email}
            onChange={(event) => setEmail(event.target.value)} />
        </label>
        {['sign-in', 'sign-up'].includes(mode) && <label key={mode}>Password
          <input name="password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            required minLength={mode === 'sign-up' ? 8 : undefined} maxLength={128} />
        </label>}
        <button className={styles.primary} disabled={busy}>{buttons[mode]}</button>
      </form>
      {feedback && <p className={feedback.confirmation ? styles.confirmation : undefined}
        role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
      <div className={styles.actions}>
        {mode !== 'sign-in' && <button className={styles.secondary} type="button" disabled={busy}
          onClick={() => changeMode('sign-in')}>Back to sign in</button>}
        {mode === 'sign-in' && <>
          <button className={styles.secondary} type="button" disabled={busy} onClick={() => changeMode('sign-up')}>Create an account</button>
          <button className={styles.secondary} type="button" disabled={busy} onClick={() => changeMode('forgot')}>Forgot your password?</button>
        </>}
        {['sign-in', 'sign-up'].includes(mode) && <button className={styles.secondary} type="button" disabled={busy}
          onClick={() => changeMode('resend-confirmation')}>Resend confirmation email</button>}
      </div>
    </div>
  );
}

const legacyKey = 'wherewear.account.v1';

export function LocalAccountImport() {
  const userId = useAccount()?.user?.id;
  const { importLocal } = useAccountActions();
  const [snapshot, setSnapshot] = useState(null);
  const [state, setState] = useState({});

  useEffect(() => {
    setSnapshot(null);
    setState({});
    if (!userId) return;
    try {
      const raw = localStorage.getItem(legacyKey);
      if (!raw || sessionStorage.getItem(legacyKey + '.dismissed.' + userId)) return;
      const data = JSON.parse(raw);
      if (data?.profile || data?.storeIds?.length || data?.websites?.length || data?.items?.length) {
        setSnapshot({ raw, data, userId });
      }
    } catch {
      // Browser storage may be disabled.
    }
  }, [userId]);

  function dismiss() {
    try {
      sessionStorage.setItem(legacyKey + '.dismissed.' + userId, 'true');
    } catch {
      // The dismissal still applies to the current view.
    }
    setSnapshot(null);
  }

  async function transfer() {
    setState({ busy: true });
    try {
      await importLocal({
        profile: snapshot.data.profile ?? null, storeIds: snapshot.data.storeIds ?? [],
        websites: snapshot.data.websites ?? [], items: snapshot.data.items ?? [],
      });
      try {
        if (localStorage.getItem(legacyKey) === snapshot.raw) localStorage.removeItem(legacyKey);
      } catch {
        // Server-side import is idempotent.
      }
      setSnapshot(null);
      setState({ done: userId });
    } catch (error) {
      setState({ error: error.message });
    }
  }

  if (!snapshot || snapshot.userId !== userId) {
    return state.done && state.done === userId ? <p className={styles.importBanner} role="status">Browser data imported.</p> : null;
  }
  return (
    <section className={styles.importBanner} aria-label="Import browser data">
      <p>Import this browser’s saved profile, favorite stores, and products into your account?</p>
      <div className={styles.actions}>
        <button className={styles.primary} disabled={state.busy} onClick={transfer}>Import</button>
        <button className={styles.secondary} disabled={state.busy} onClick={dismiss}>Skip for now</button>
      </div>
      {state.error && <p role="alert">{state.error}</p>}
    </section>
  );
}
