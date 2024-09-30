import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import DataContractList from '@/modules/data-contract/views/list';

export default function DataContracts() {
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('data-contract:read') ? (
        <DataContractList />
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
