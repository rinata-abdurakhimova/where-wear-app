'use client';

import { useInterface } from '../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { favoriteKey } from '../lib/favorites';
import { useAccountActions } from '../lib/account-provider';
import { AuthForm } from './AccountAccess';
import accountStyles from './account/AccountWorkspace.module.scss';
import styles from './Results.module.scss';

export default function FavoriteButton({ snapshot, savedItem }) {
  const { t } = useInterface();
  const { account, saveFavorite, removeFavorite } = useAccountActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  const key = savedItem?.key ?? favoriteKey(snapshot);
  const saved = Boolean(savedItem) || Boolean(account?.items.some((item) => item.key === key));

  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  async function change() {
    setError('');
    if (!account.user) {
      setOpen(true);
      return;
    }
    setBusy(true);
    try {
      if (saved) await removeFavorite(key);
      else await saveFavorite(snapshot);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAfterSignIn(user) {
    dialog.current?.close();
    setBusy(true);
    try {
      await saveFavorite(snapshot, user.id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const action = saved ? t('Remove from favorites') : t('Save item');
  return (
    <>
      <button className={styles.favorite} type="button" disabled={busy || !account} aria-pressed={saved}
        aria-label={action + ': ' + (savedItem?.title ?? snapshot.title)} onClick={change}>
        <Heart size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden />
        {action}
      </button>
      {error && <p role="alert">{t(error)}</p>}
      {open && <dialog ref={dialog} className={accountStyles.dialog} aria-label={t('Sign in to save this product')}
        onClose={() => setOpen(false)}>
        <form method="dialog"><button className={accountStyles.secondary}>{t('Close')}</button></form>
        <AuthForm onSignedIn={saveAfterSignIn} />
      </dialog>}
    </>
  );
}
