import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import { MyPipelines } from '@/modules/pipeline/views/list';

export default function Hops() {
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('pipeline:read') ? (
        <>
          <TopBar route="pipelines" />
          <MyPipelines />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
