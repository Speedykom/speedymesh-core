import { useRouter } from 'next/router';
import ProfilePage from '@/modules/profile/components/ProfilePage';

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? '';

export default function PersonProfilePage() {
  const router = useRouter();
  return <ProfilePage type="user" identifier={first(router.query.username)} />;
}
