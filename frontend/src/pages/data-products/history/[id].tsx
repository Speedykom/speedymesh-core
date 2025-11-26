import Layout from '@/common/components/Dashboard/Layout';
import 'diff2html/bundles/css/diff2html.min.css';
import DifferenceViewer from '@/common/components/DataProductsView/DifferenceViewer';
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
      <div>
        <Layout>
          <div className="flex justify-between my-1">
            <div className="flex space-x-1">
              <p className="text-xl text-[#374151] font-[400] m-1">
                {objectName}
              </p>
            </div>
          </div>
          <hr />
          <DifferenceViewer
            dataProductId={id as string}
            objectName={objectName as string}
            versionId={versionId as string}
          />
        </Layout>
      </div>
    );
  }
}
