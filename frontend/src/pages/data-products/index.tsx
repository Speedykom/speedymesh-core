import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import DataProductList from '@/modules/data-product/views/list';

export default function DataProducts() {
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('data-product:read') ? (
        <DataProductList />
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
