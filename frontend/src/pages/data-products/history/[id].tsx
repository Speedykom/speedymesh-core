import Layout from '@/common/components/layout/Layout';
import DifferenceViewer from '@/modules/data-product/components/DataProductsView/DifferenceViewer';
//import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';

export default function DataProductHistory() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, name, versionId } = router.query;
  const objectName = `${name}.yaml`;

  if (!name) {
    return <div>{t('shared.changeHistoryError')}</div>;
  } else {
    return (
      <Layout>
        <div>
          <p className="text-xl text-gray-700 font-[400] mb-4">{objectName}</p>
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
