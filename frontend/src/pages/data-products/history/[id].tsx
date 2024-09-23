import Layout from '@/common/components/Dashboard/Layout';
import 'diff2html/bundles/css/diff2html.min.css';
import { Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import DifferenceViewer from '@/common/components/DataProductsView/DifferenceViewer';
import Link from 'next/link';

export default function DataProductHistory() {
  const { t } = useTranslation();
  return (
    <div>
      <Layout>
        <div className="flex justify-between my-1">
          <div className="flex space-x-1">
            <p className="text-xl text-[#374151] font-[400] m-1">
              <Link href="/data-products/1">Covid-19 Deaths</Link>
            </p>
          </div>
          <div className="mr-2 space-x-1">
            <Button
              variant="secondary"
              className="hover:bg-transparent text-[#3B82F6]"
              size="md"
            >
              {t('dataProductDetails.editButton')}
            </Button>
            <Button
              variant="secondary"
              className="hover:bg-transparent text-[#3B82F6]"
              size="md"
            >
              {t('dataProductDetails.deleteButton')}
            </Button>
          </div>
        </div>
        <hr />
        <DifferenceViewer />
      </Layout>
    </div>
  );
}
