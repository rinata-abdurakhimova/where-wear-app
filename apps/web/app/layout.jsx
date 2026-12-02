import '@fontsource-variable/inter';
import Header from './Header';
import { LocalAccountImport } from './AccountAccess';
import { AccountProvider } from '../lib/account-provider';
import './globals.scss';

export const metadata = {
  title: 'WhereWear — Find clothing you can actually order',
  description: 'Find clothing that fits your requirements and ships to your destination.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AccountProvider>
          <Header />
          <LocalAccountImport />
          {children}
        </AccountProvider>
      </body>
    </html>
  );
}
