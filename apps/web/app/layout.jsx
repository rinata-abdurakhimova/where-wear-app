import '@fontsource-variable/inter';
import Header from './Header';
import { LocalAccountImport } from './AccountAccess';
import SearchCatalog from './SearchCatalog';
import { AccountProvider } from '../lib/account-provider';
import { MonthlyBudgetProvider } from '../features/monthly-frog/MonthlyBudget';
import { PurchasesProvider } from '../features/purchases/PurchasesProvider';
import './globals.scss';

export const metadata = {
  title: 'WhereWear — Finding clothes shouldn’t take all evening',
  description: 'Describe what you want or upload an outfit photo. Search your favorite stores and shortlist clothes by size, fabric, and budget.',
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
              <SearchCatalog />
              {children}
            </MonthlyBudgetProvider>
          </PurchasesProvider>
        </AccountProvider>
      </body>
    </html>
  );
}
