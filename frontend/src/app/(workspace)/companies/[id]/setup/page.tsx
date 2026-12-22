import { CompanySetupFlow } from '@/features/companies/components/CompanySetupFlow';

export default async function CompanySetupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CompanySetupFlow companyId={id} />;
}
