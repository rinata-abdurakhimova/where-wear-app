import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <h1 id="hero-title">Find clothing you can<br className={styles.heroBreak} /> <em>actually order.</em></h1>
        <p className={styles.intro}>Describe what you’re looking for and see which stores have your size, meet your requirements, and deliver to you.</p>
        <Link className={styles.cta} href="/search">
          Go to the search catalog
          <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
        </Link>
      </section>
    </main>
  );
}
