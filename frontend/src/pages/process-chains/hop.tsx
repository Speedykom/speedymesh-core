import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import React from 'react';
import { getPublicEnv } from '@/common/config/public-env';

export default function ProcessChains() {
  return (
    <Layout>
      <TopBar />
      <iframe
        src={getPublicEnv('NEXT_PUBLIC_HOP_UI')}
        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
      />
    </Layout>
  );
}
