import { NotFound } from '@/common/components/ui/NotFound';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import ProcessChainList from '@/modules/process/views/list';
import React from 'react';

export default function ProcessChains() {
  const { hasPermission } = usePermission();
  return (
    <Layout>
      <TopBar />
      {hasPermission('process:read') ? <ProcessChainList /> : <NotFound />}
    </Layout>
  );
}
