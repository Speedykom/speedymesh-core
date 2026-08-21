import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import React from 'react';
import getConfig from 'next/config';

const { publicRuntimeConfig } = getConfig();

export default function ProcessChains() {
  return (
    <Layout>
      <TopBar />
      <iframe src={publicRuntimeConfig.NEXT_HOP_UI} />
    </Layout>
  );
}
