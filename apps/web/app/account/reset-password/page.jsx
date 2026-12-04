import { getInterface } from '../../../lib/interface-server';
import styles from '../../section.module.scss';
import ResetPassword from './ResetPassword';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('Reset password — WhereWear') };
}

export default async function ResetPasswordPage() {
  const { t } = await getInterface();
  return <main className={styles.page}>
    <h1>{t('Reset password')}</h1>
    <ResetPassword />
  </main>;
}
