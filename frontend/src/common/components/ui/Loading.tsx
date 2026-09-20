import { PageLoader } from './PageLoader';

export const Loading = () => (
  <div className="h-screen flex items-center justify-center bg-tremor-background-muted">
    <PageLoader />
  </div>
);
