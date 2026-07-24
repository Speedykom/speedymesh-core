import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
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
