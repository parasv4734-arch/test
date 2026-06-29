import BillingInvoice from "../page";

interface PageProps {
  params: Promise<{ tab: string }>;
}

export default async function BillingTabPage({ params }: PageProps) {
  const { tab } = await params;
  return <BillingInvoice initialTab={tab} />;
}
