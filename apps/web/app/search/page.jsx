import { getInterface } from '../../lib/interface-server';

export async function generateMetadata() {
  const { t } = await getInterface();
  return { title: t('Search catalog — WhereWear') };
}

export default function SearchPage() {
  // The root layout keeps the catalog mounted across client-side navigation.
  return null;
}
