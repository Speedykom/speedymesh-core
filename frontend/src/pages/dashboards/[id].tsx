import { useEffect, useRef } from 'react';
import { embedDashboard } from '@superset-ui/embedded-sdk';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import getConfig from 'next/config';
import { usePermission } from '@/common/hooks/use-permission';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useRouter } from 'next/router';
import {
  useEnableDashboardMutation,
  useGenerateGuestTokenMutation,
} from '@/modules/superset/superset';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

const { publicRuntimeConfig } = getConfig();

export default function SupersetDashboard() {
  const router = useRouter();
  const id = router.query.id as string;
  const { hasPermission } = usePermission();

  return (
    <ModuleGate module="dashboards" fallback={<Unauthorized />}>
      {hasPermission('dashboard:read') ? (
        <SupersetDashboardContent id={id} />
      ) : (
        <Unauthorized />
      )}
    </ModuleGate>
  );
}

function SupersetDashboardContent({ id }: { id: string }) {
  const [enableDashboard] = useEnableDashboardMutation();
  const [generateGuestToken] = useGenerateGuestTokenMutation();
  const ref = useRef(null);

  const embedDash = async () => {
    const response = await enableDashboard(id);
    if (ref.current && response && 'data' in response) {
      const { uuid } = response.data.result;
      await embedDashboard({
        id: uuid, // given by the Superset embedding UI
        supersetDomain: publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_GUEST_URL,
        mountPoint: ref.current, // html element in which iframe render
        fetchGuestToken: async () => {
          const res = await generateGuestToken(uuid);
          return 'data' in res ? res.data.token : '';
        },
        dashboardUiConfig: {
          hideTitle: true,
          hideTab: true,
          filters: {
            expanded: true,
            visible: true,
          },
        },
      });
    }
  };

  useEffect(() => {
    if (id) {
      embedDash();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <Layout>
      <TopBar />
      {/* 4rem accounts for the fixed top bar; Layout's own content padding
          still adds a small amount of scroll beyond this, which is preferable
          to the previous h-screen overflowing by the top bar's height too. */}
      <div ref={ref} className="h-[calc(100vh-4rem)] embed-iframe-container" />
    </Layout>
  );
}
