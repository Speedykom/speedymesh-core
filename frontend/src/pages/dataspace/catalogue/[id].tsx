import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

// See catalogue/index.tsx: an old link to one offer lands on Requests we sent
// too.
export default function CatalogueAssetDetailPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/dataspace/my-requests?from=catalogue');
  }, [router]);
  return null;
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
