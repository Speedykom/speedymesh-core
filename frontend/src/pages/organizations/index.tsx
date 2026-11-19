import { NotFound } from '@/common/components/ui/NotFound';
import Layout from '@/common/components/layout/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import TopBar from '@/common/components/layout/TopBar';
import OrganizationList from '@/common/components/SuperAdmin/orgs-list';

export default function OrganizationsIndex() {
  const { hasPermission } = usePermission();

  return (
    <Layout>
      {hasPermission('organization:read') ? (
        <>
          <TopBar />
          <OrganizationList />
        </>
      ) : (
        <>
          <NotFound />
        </>
      )}
    </Layout>
  );
}
