import { Unauthorized } from '@/common/components/ui/Unauth';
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
      {hasPermission('process:read') ? <ProcessChainList /> : <Unauthorized />}
    </Layout>
  );
}
