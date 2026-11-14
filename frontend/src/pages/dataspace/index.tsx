import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import OverviewView from '@/modules/dataspace/views/OverviewView';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function DataspaceOverviewPage() {
  return (
    <Layout>
      <DataspacePageGate>
        <OverviewView />
      </DataspacePageGate>
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
