'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import PageHeading from '@/common/components/ui/PageHeading';
import Tabs from '@/common/components/ui/Tabs';
import { useSetTabBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import {
  selectActiveTourTask,
  selectTourTabRequest,
} from '@/common/redux/TourSlice';
import { useListConnectionsQuery } from '@/modules/connection/connection';
import { healthOf } from '@/modules/connection/utils/fields';
import ConnectionsList from '@/modules/connection/views/list';
import { MyPipelines } from './list';

type HubTab = 'pipelines' | 'connections';

// Everything about getting data in lives on one page: the pipelines, and the
// sources they read from. The tab is kept in the address so a link opens the
// right one.
export default function PipelinesHub() {
  const { t } = useTranslation();
  const router = useRouter();
  const active: HubTab =
    router.query.tab === 'connections' ? 'connections' : 'pipelines';

  const { data } = useListConnectionsQuery();
  const sources = data?.connections ?? [];
  const failing = sources.some((c) => healthOf(c.lastTest) === 'failed');

  // The guided tour's pipeline steps point at the create and upload buttons,
  // the filters and the list, which only the Pipelines tab shows, so the tour
  // opens that tab when someone starts it from Data sources.
  const tourWantsTab = useSelector(selectTourTabRequest);
  useEffect(() => {
    if (tourWantsTab === 'pipelines' && active !== 'pipelines') {
      router.replace({ pathname: '/pipelines', query: {} }, undefined, {
        shallow: true,
      });
    }
  }, [tourWantsTab, active, router]);

  // Home > Data Pipelines > Data sources, so the trail says where you are.
  useSetTabBreadcrumb(
    active === 'connections' ? t('dataPipelines.tabs.connections') : null
  );

  const select = (tab: HubTab) =>
    router.replace(
      { pathname: '/pipelines', query: tab === 'pipelines' ? {} : { tab } },
      undefined,
      { shallow: true }
    );

  // The guided tour opens the data sources tab for its data source steps
  // (SPEED-2095), and the page goes back to the tab it was on afterwards.
  // Not after a walkthrough of adding a real data source: whoever just saved
  // one stays where it is listed.
  const tourTab = useSelector(selectTourTabRequest);
  const tourTask = useSelector(selectActiveTourTask);
  const beforeTour = useRef<HubTab | null>(null);
  const walkedThrough = useRef(false);
  useEffect(() => {
    if (tourTab === 'connections') {
      if (beforeTour.current === null) beforeTour.current = active;
      walkedThrough.current = !!tourTask;
      if (active !== 'connections') select('connections');
    } else if (beforeTour.current !== null) {
      const back = beforeTour.current;
      beforeTour.current = null;
      if (walkedThrough.current) {
        walkedThrough.current = false;
        return;
      }
      if (back !== active) select(back);
    }
    // select is rebuilt on every render; the tab is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourTab, tourTask, active]);

  const header = (
    <>
      <PageHeading
        title={t('topbar.dataPipelines')}
        subtitle={t('dataPipelines.hubSubtitle')}
        className="mb-0"
      />
      <Tabs
        tabs={[
          { key: 'pipelines', label: t('dataPipelines.tabs.pipelines') },
          {
            key: 'connections',
            label: t('dataPipelines.tabs.connections'),
            count: sources.length,
            icon: failing ? (
              <span
                role="img"
                aria-label={t('dataPipelines.tabs.needsAttention')}
                title={t('dataPipelines.tabs.needsAttention')}
                className="block h-2 w-2 rounded-full bg-red-500"
              />
            ) : undefined,
          },
        ]}
        activeKey={active}
        onChange={select}
        className="mb-0"
      />
    </>
  );

  return active === 'connections' ? (
    <ConnectionsList header={header} />
  ) : (
    <MyPipelines header={header} />
  );
}
