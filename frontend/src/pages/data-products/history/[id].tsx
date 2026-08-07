import Layout from '@/common/components/layout/Layout';
import DifferenceViewer from '@/modules/data-product/components/DataProductsView/DifferenceViewer';
//import Link from 'next/link';
import { useRouter } from 'next/router';

export default function DataProductHistory() {
  const router = useRouter();
  const { id, name, versionId } = router.query;
  const objectName = `${name}.yaml`;

  if (!name) {
    return <div>Error Fetching Change History</div>;
  } else {
    return (
      <Layout>
        <div>
          <p className="text-xl text-[#374151] font-[400] mb-4">{objectName}</p>
          <hr className="mb-4" />
          <DifferenceViewer
            dataProductId={id as string}
            objectName={objectName as string}
            versionId={versionId as string}
          />
        </div>
      </Layout>
    );
  }
}
