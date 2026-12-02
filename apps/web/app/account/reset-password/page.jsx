import styles from '../../section.module.scss';
import ResetPassword from './ResetPassword';

export const metadata = { title: 'Reset password — WhereWear' };

export default function ResetPasswordPage() {
  return <main className={styles.page}>
    <h1>Reset password</h1>
    <ResetPassword />
  </main>;
}
