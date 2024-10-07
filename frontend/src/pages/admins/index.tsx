import Layout from '@/common/components/Dashboard/Layout';
import AdminsList from '@/common/components/SuperAdmin/admins-list';

export default function AdminsIndex() {
  return (
    <Layout>
      <h1 className="font-bold text-3xl text-accent">Admins Management</h1>
      <AdminsList />
    </Layout>
  );
}
