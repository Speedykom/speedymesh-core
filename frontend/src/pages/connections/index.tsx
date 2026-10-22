import { useEffect } from 'react';
import { useRouter } from 'next/router';

// Connections now live in a tab of the Data Pipelines page. The old address
// still works, so links and bookmarks land on the right place.
export default function Connections() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/pipelines?tab=connections');
  }, [router]);
  return null;
}
