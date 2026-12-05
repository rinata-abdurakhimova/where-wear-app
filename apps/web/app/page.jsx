'use client';

import { useInterface } from '../lib/interface-provider';
import { ArrowRight, Camera, Shirt, SlidersHorizontal, Store, Wallet } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import sweater from '../public/cranberry-sweater.webp';
import HomeAccountLink from './HomeAccountLink';
import styles from './page.module.scss';

const features = [
  { title: 'Search your favorite stores', Icon: Store, description: 'Tell WhereWear what you want once. It searches your chosen shops and shows which details still need checking.' },
  { title: 'Shop the Look', Icon: Camera, description: 'Saved an outfit for a wedding or a night out? Upload the photo, skip the pieces you already own, and find alternatives for the rest.' },
  { title: 'Your Wardrobe', Icon: Shirt, description: 'Add the clothes you already own to your account. When you search, WhereWear can bring pieces that go with them higher in your results.' },
  { title: 'Find Similar with Changes', Icon: SlidersHorizontal, description: 'Love the cut but wish it came without the print? Tell WhereWear what to change and keep the details you liked.' },
  { title: 'Meet the Budget Frog', Icon: Wallet, description: 'Set a monthly limit and check a price before you buy. If it’s over, look for similar pieces within your budget.' },
];

export default function Home() {
  const { t } = useInterface();
  return (
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <h1 id="hero-title">{t('Finding a sweater online') + ' '} <em>{t('shouldn’t take all evening.')}</em></h1>
          <p className={styles.intro}>{t('Describe what you want or upload a look you love. WhereWear searches the stores you choose and brings back a shortlist based on what matters to you, from fabric and size to price.')}</p>
          <div className={styles.actions}>
            <Link className={styles.cta} href="/search">
              {t('Find clothes') + ' '} <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
            </Link>
            <Link className={styles.secondary} href="/look">
              <Camera size={18} strokeWidth={1.5} aria-hidden /> {' ' + t('Shop the Look')}
            </Link>
          </div>
          <HomeAccountLink />
        </div>
        <figure className={styles.example}>
          <Image src={sweater} alt={t('A cranberry red ribbed crewneck sweater')} unoptimized />
          <figcaption>
            <span>{t('Example search')}</span>
            <q>{t('A red sweater, size M, 100% cotton, up to $60.')}</q>
          </figcaption>
        </figure>
      </section>
      <section className={styles.features} aria-label={t('WhereWear features')}>
        {features.map(({ title, Icon, description }) => (
          <article key={title}>
            <Icon size={22} strokeWidth={1.5} aria-hidden />
            <h2>{t(title)}</h2>
            <p>{t(description)}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
