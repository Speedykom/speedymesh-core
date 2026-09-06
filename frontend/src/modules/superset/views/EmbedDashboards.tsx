import { DashboardListResult } from '../interface';
import { StarIcon } from '@heroicons/react/24/solid';
import { useEffect, useRef, useState } from 'react';
import {
  useEnableDashboardMutation,
  useGenerateGuestTokenMutation,
} from '../superset';

import { embedDashboard } from '@superset-ui/embedded-sdk';

import { useTranslation } from 'react-i18next';
import Tabs from '@/common/components/ui/Tabs';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { LayoutDashboard } from 'lucide-react';

type EmbeddedDashboardProps = {
  dashboardId: string;
  selectedDashboard: string | null;
  supersetBaseUrl: string;
};

const EmbeddedDashboard: React.FC<EmbeddedDashboardProps> = ({
  dashboardId,
  selectedDashboard,
  supersetBaseUrl,
}) => {
  const [enableDashboard] = useEnableDashboardMutation();
  const [generateGuestToken] = useGenerateGuestTokenMutation();
  const ref = useRef<HTMLDivElement>(null);
  const isActive = dashboardId === selectedDashboard;

  useEffect(() => {
    const embedDash = async () => {
      if (!isActive) {
        return;
      }

      const response = await enableDashboard(dashboardId);

      if (ref.current && response && 'data' in response) {
        const { uuid } = response.data.result;
        await embedDashboard({
          id: uuid,
          supersetDomain: supersetBaseUrl,
          mountPoint: ref.current,
          fetchGuestToken: async () => {
            const res = await generateGuestToken({ id: dashboardId, uuid });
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

    embedDash();
  }, [
    isActive,
    dashboardId,
    enableDashboard,
    generateGuestToken,
    supersetBaseUrl,
  ]);

  return (
    <>
      {isActive && (
        <div
          ref={ref}
          className="h-[calc(100vh-4rem)] embed-iframe-container"
        />
      )}
    </>
  );
};

export const EmbedDashboards = (inputs: {
  data: DashboardListResult[];
  supersetBaseUrl: string;
}) => {
  return (
    <>
      {inputs.data.length ? (
        <ShowEmbeddedDashboards
          data={inputs.data}
          supersetBaseUrl={inputs.supersetBaseUrl}
        ></ShowEmbeddedDashboards>
      ) : (
        <NoEmbeddedDashboards></NoEmbeddedDashboards>
      )}
    </>
  );
};

const ShowEmbeddedDashboards = (inputs: {
  data: DashboardListResult[];
  supersetBaseUrl: string;
}) => {
  const [selectedDashboard, setSelectedDashboard] = useState<string | null>(
    inputs.data[0]?.id.toString() ?? null
  );

  const handleTabClick = (dashboardId: string) => {
    setSelectedDashboard(dashboardId);
  };

  useEffect(() => {
    if (inputs.data.length) {
      handleTabClick(selectedDashboard ?? inputs.data[0].id.toString());
    }
  }, [inputs.data, selectedDashboard]);

  return (
    <div>
      <Tabs
        tabs={inputs.data.map((dashboard) => ({
          key: dashboard.id.toString(),
          label: dashboard.dashboard_title,
          icon: <StarIcon className="w-4 h-4 text-yellow-400" />,
        }))}
        activeKey={selectedDashboard ?? ''}
        onChange={handleTabClick}
      />
      {inputs.data?.map((dashboard: DashboardListResult) => (
        <EmbeddedDashboard
          supersetBaseUrl={inputs.supersetBaseUrl}
          key={dashboard.id}
          dashboardId={dashboard.id.toString()}
          selectedDashboard={selectedDashboard}
        />
      ))}
    </div>
  );
};

export const NoEmbeddedDashboards = () => {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={LayoutDashboard}
      title={t('dashboardFeature.noFavoriteDashboardsFound')}
      description={t('home.no_fav_dashboards_msg')}
    />
  );
};
