import Layout from '@/common/components/Dashboard/Layout';
import RequestList from '@/common/components/SuperAdmin/request-list';

export default function RequestsPage() {
  return (
    <Layout>
      <h1 className="font-bold text-3xl text-accent">Access Management</h1>
      <RequestList />
    </Layout>
  );
}
