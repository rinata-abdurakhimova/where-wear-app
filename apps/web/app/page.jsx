import { MapPin, Shirt } from 'lucide-react';
import SearchWorkspace from './SearchWorkspace';
import styles from './page.module.scss';

export default function Home() {
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a href="/" className={styles.wordmark}>
            <span className={styles.brandIcon}><Shirt size={19} strokeWidth={1.5} aria-hidden /></span>
            WhereWear
          </a>
          <a href="#search" className={styles.headerLink}>Search catalog</a>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <p className={styles.coverage}><MapPin size={15} strokeWidth={1.5} aria-hidden /> Ukraine delivery demo</p>
          <h1 id="hero-title">Find clothing you can<br className={styles.heroBreak} /> <em>actually order.</em></h1>
          <p className={styles.intro}>Describe what you’re looking for and see which stores have your size, meet your requirements, and deliver to you.</p>
          <SearchWorkspace />
        </section>
      </main>
    </>
  );
}
