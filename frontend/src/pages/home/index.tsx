import Layout from '@/common/components/Dashboard/Layout';
import getConfig from 'next/config';

export default function Home() {
  const { publicRuntimeConfig } = getConfig();

  return (
    <Layout>
      <iframe
        src={publicRuntimeConfig.NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME}
        className="w-full h-screen border-none"
      />
    </Layout>
  );
}
