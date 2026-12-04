import '@fontsource-variable/inter';
import Header from './Header';
import { LocalAccountImport } from './AccountAccess';
import { AccountProvider } from '../lib/account-provider';
import { MonthlyBudgetProvider } from '../features/monthly-frog/MonthlyBudget';
import { PurchasesProvider } from '../features/purchases/PurchasesProvider';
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
          <PurchasesProvider>
            <MonthlyBudgetProvider>
              <Header />
              <LocalAccountImport />
              {children}
            </MonthlyBudgetProvider>
          </PurchasesProvider>
        </AccountProvider>
      </body>
    </html>
  );
}
