import '@fontsource-variable/inter';
import Header from './Header';
import { LocalAccountImport } from './AccountAccess';
import SearchCatalog from './SearchCatalog';
import { AccountProvider } from '../lib/account-provider';
import { InterfaceProvider } from '../lib/interface-provider';
import { getInterface, interfaceVersion } from '../lib/interface-server';
import { MonthlyBudgetProvider } from '../features/monthly-frog/MonthlyBudget';
import { PurchasesProvider } from '../features/purchases/PurchasesProvider';
import './globals.scss';

export async function generateMetadata() {
  const { t } = await getInterface();
  return {
    title: t('WhereWear — Finding clothes shouldn’t take all evening'),
    description: t('Describe what you want or upload an outfit photo. Search your favorite stores and shortlist clothes by size, fabric, and budget.'),
  };
}

export default async function RootLayout({ children }) {
  const { locale, dir, messages, browserLocale, preferredLanguage } = await getInterface();
  return (
    <html lang={locale} dir={dir}>
      <body>
        <AccountProvider>
          <InterfaceProvider locale={locale} messages={messages} version={interfaceVersion}
            browserLocale={browserLocale} preferredLanguage={preferredLanguage}>
            <PurchasesProvider>
              <MonthlyBudgetProvider>
                <Header />
                <LocalAccountImport />
                <SearchCatalog />
                {children}
              </MonthlyBudgetProvider>
            </PurchasesProvider>
          </InterfaceProvider>
        </AccountProvider>
      </body>
    </html>
  );
}
