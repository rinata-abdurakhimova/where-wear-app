import { Calculator, Sparkles } from 'lucide-react';
import styles from './SearchBudgetFrog.module.scss';

export default function SearchFrogArt({ pose }) {
  return (
    <span className={styles.art} aria-hidden="true">
      <img className={styles.frog} src="/frog-mascot.webp" alt="" width={39} height={39} />
      {pose === 'calculator' && <Calculator className={styles.prop} size={19} />}
      {pose === 'celebrate' && <Sparkles className={styles.prop} size={19} />}
    </span>
  );
}
