import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

// Browsing outside participants' offers waits for a catalogue the connector
// supplies (SPEED-1470). Until then the old address lands on Requests we
// sent, which says so.
export default function CataloguePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/dataspace/my-requests?from=catalogue');
  }, [router]);
  return null;
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
