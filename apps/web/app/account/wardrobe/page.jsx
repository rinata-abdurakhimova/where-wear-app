import Link from 'next/link';
import styles from '../../section.module.scss';
import WardrobeWorkspace from './WardrobeWorkspace';

export const metadata = { title: 'Wardrobe — WhereWear' };

export default function WardrobePage() {
  return (
    <main className={styles.page}>
      <Link href="/account">Account</Link>
      <h1>Wardrobe</h1>
      <WardrobeWorkspace />
    </main>
  );
}
