import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import TopBar from '@/common/components/layout/TopBar';
import OrganizationList from '@/common/components/SuperAdmin/orgs-list';

export default function OrganizationsIndex() {
  const { hasPermission } = usePermission();

  return (
    <Layout>
      {hasPermission('organization:read') ? (
        <>
          <TopBar route="" />
          <OrganizationList />
        </>
      ) : (
        <>
          <Unauthorized />
        </>
      )}
    </Layout>
  );
}
