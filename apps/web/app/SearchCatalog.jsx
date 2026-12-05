'use client';

import { useInterface } from '../lib/interface-provider';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { useAccount } from '../lib/account-provider';
import styles from './section.module.scss';

function SearchLoading() {
  const { t } = useInterface();
  return <p role="status">{t('Loading search…')}</p>;
}

const SearchWorkspace = dynamic(() => import('./SearchWorkspace'), { loading: SearchLoading });

export default function SearchCatalog() {
  const { t } = useInterface();
  const visible = usePathname() === '/search';
  const account = useAccount();
  const catalog = useRef(null);
  const [session, setSession] = useState({ visited: visible, owner: null, version: 0 });
  const owner = account && !account.error ? account.user?.id ?? null : session.owner;

  if (owner !== session.owner || (visible && !session.visited)) {
    const reset = session.owner !== null && owner !== session.owner;
    setSession({
      visited: visible || (!reset && session.visited),
      owner,
      version: reset ? session.version + 1 : session.version,
    });
  }

  useLayoutEffect(() => {
    if (!visible) {
      // Native modal dialogs live in the browser's top layer.
      catalog.current?.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
    }
  }, [visible]);

  if (!session.visited) return null;

  return (
    <main ref={catalog} className={`${styles.page} ${styles.widePage}`} hidden={!visible} inert={!visible}>
      <h1>{t('Search catalog')}</h1>
      <SearchWorkspace key={session.version} />
    </main>
  );
}
