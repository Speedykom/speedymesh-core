import Layout from '@/common/components/Dashboard/Layout';
import { Unauthorized } from '@/common/components/common/unauth';
import { UserList } from '@/modules/user/views/List';
import { usePermission } from '@/common/hooks/use-permission';
import TopBar from '@/common/components/Dashboard/TopBar';

export const LoadUsers = () => {
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('users:delete') ? (
        <>
          <TopBar route="users" />
          <UserList />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
};

export default function User() {
  return <LoadUsers />;
}
