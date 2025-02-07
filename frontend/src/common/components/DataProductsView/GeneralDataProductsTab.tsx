import { Badge, Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { IoMdClose } from 'react-icons/io';
import { DataProduct } from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import { DagDetails } from '@/modules/process/interface';
interface GeneralDataProductsProps {
  dataProduct: DataProduct;
}

export default function GeneralDataProducts({
  dataProduct,
}: GeneralDataProductsProps) {
  const { t } = useTranslation();
  // console.log(dataProduct.name);
  const { data, refetch } = useGetDagByIdQuery(dataProduct.name);
  console.log(data);
  console.log(data?.dag.next_dagrun);

  const formattedNextExecution = new Date(
    data?.dag.next_dagrun
  ).toLocaleDateString();

  return (
    <section className="grid grid-rows-2 grid-cols-3 gap-3 max-w-4xl my-3">
      <Card className=" row-span-2 col-span-1 space-y-1 m-0!">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardNameLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.name}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardDescriptionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.description}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardAccessTypeLabel')}
          </p>
          {/* <p className="text-[#6B7280] text-sm">{dataProduct.access_type}</p> */}
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardOwnerLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct?.owner_name}</p>
        </div>
      </Card>
      <Card className=" row-span-2 col-span-1 flex flex-col justify-center gap-y-3">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardDataPipelineLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.data_pipeline}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardScheduleIntervalLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">
            {dataProduct.scheduleInterval}
          </p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardNextExecutionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{formattedNextExecution}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardTagsLabel')}
          </p>
          <div className="flex flex-wrap gap-x-1 my-1">
            {(dataProduct.tags?.length
              ? dataProduct.tags
              : ['default-tag-1', 'default-tag-2']
            ).map((tag) => (
              <Badge
                key={tag}
                className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]"
              >
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      </Card>
      <Card className=" row-span-1 col-span-1 flex items-center">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.thirdCardTotalConsumersLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.consumers}</p>
        </div>
      </Card>
      <Card className=" row-span-1 col-span-1 flex items-center">
        <div className="space-y-1">
          <p className="text-lg py-1">Data Contract</p>
          <Badge className=" bg-[#ffd5e0] border-[#be123d4b] border-[1px] !rounded-[7px] h-7">
            <span className="text-lg text-[#BE123C]">
              {' '}
              <IoMdClose
                color="#BE123C"
                className="inline-block relative bottom-[.1rem]"
              />{' '}
              2 Checks Failed
            </span>
          </Badge>
        </div>
      </Card>
    </section>
  );
}
