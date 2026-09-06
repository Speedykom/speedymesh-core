import branding from '@/common/config/branding';
import WorkspaceLandingPage from '@/modules/home/components/WorkspaceLandingPage';
import DashboardHome from './dashboard';

export default function Home() {
  if (branding.home.layout === 'workspace') {
    return <WorkspaceLandingPage />;
  }

  return <DashboardHome />;
}
