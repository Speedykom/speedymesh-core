import { Badge, Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { DataProduct } from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import { useGetTagsQuery } from '@/modules/data-product/data-product';
import { Tag } from '@/modules/data-product/interface';
// import { useSelector } from 'react-redux';
// import { useGetUserQuery } from '@/modules/user/user';
// import { selectCurrentUser } from '@/modules/auth/auth';
import { Button } from '@tremor/react';
import {
  useUpdateDataContractMutation,
  useTriggerValidationMutation,
} from '@/modules/data-contract/data-contract';
import { toast } from 'react-toastify';
import { useState } from 'react';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid';
import getConfig from 'next/config';
const { publicRuntimeConfig } = getConfig();
interface GeneralDataProductsProps {
  dataProduct: DataProduct;
}
interface ValidationResult {
  runId: string;
  dataContractId: string;
  dataContractVersion: string;
  server: string;
  timestampStart: string;
  timestampEnd: string;
  result: string;
  checks: { type: string; name: string; result: string }[];
}

export default function GeneralDataProducts({
  dataProduct,
}: GeneralDataProductsProps) {
  const { t } = useTranslation();
  const [triggerValidation, { isLoading: isTriggering }] =
    useTriggerValidationMutation();
  const [status, setStatus] = useState<string | null>(null);
  const [validationResults, setValidationResults] =
    useState<ValidationResult | null>(null);
  const { data } = useGetDagByIdQuery(dataProduct.name);
  const formattedNextExecution =
    data?.next_dagrun === null || data?.next_dagrun === undefined
      ? t('dataProductDetails.nextExecutionOnceText')
      : new Date(data.next_dagrun).toLocaleDateString();
  const scheduleInterval = data?.schedule_interval?.value;
  const { data: tagsData } = useGetTagsQuery();
  const availableTags: Tag[] =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const dataProductTags = availableTags.filter((availableTag) =>
    dataProduct.tags.includes(availableTag.id)
  );
  // const currentUser = useSelector(selectCurrentUser);
  // const myId = currentUser?.id || '';
  // const { data: userData } = useGetUserQuery(myId);
  const dataContractId = dataProduct.output_ports?.[0]?.dataContractId || null;
  const [updateDataContract, { isLoading: isUpdating }] =
    useUpdateDataContractMutation();
  const serverData = {
    servers: [
      {
        server: 'minio-server',
        type: 's3',
        format: 'parquet',
        endpointUrl: `${publicRuntimeConfig.NEXT_PUBLIC_MINIO_ENDPOINT_URL}`,
        location: `s3://${publicRuntimeConfig.NEXT_PUBLIC_DATA_PRODUCTS_BUCKET}/${dataProduct.owner_id}/${dataProduct.name}/${dataProduct.name}.parquet`,
        bucket:
          `${publicRuntimeConfig.NEXT_PUBLIC_DATA_PRODUCTS_BUCKET}` ||
          'data-products',
        filepath: `${dataProduct.owner_id}/${dataProduct.name}/${dataProduct.name}.parquet`,
      },
    ],
  };

  //function to validate a data-product using the data-contract
  const handleValidate = async () => {
    try {
      // Step 1: Update the data contract with serverData
      await updateDataContract({
        id: dataContractId,
        body: serverData,
      }).unwrap();
      // Step 2: Trigger validation
      await validate(dataContractId);
    } catch (error) {
      setStatus(t('dataProductDetails.validationError'));
      toast.error(t('dataProductDetails.validationError'), {
        position: 'top-right',
        autoClose: 5000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
        progress: undefined,
        theme: 'light',
      });
    }
  };

  const validate = async (dataContractId: string) => {
    setStatus(t('dataProductDetails.validationProgress'));
    const result = await triggerValidation(dataContractId).unwrap();
    setValidationResults(result);
    setStatus(
      result.result === 'passed'
        ? t('dataProductDetails.validationPassed')
        : result.result === 'failed'
          ? t('dataProductDetails.validationFailed')
          : result.result === 'error'
            ? t('dataProductDetails.validationError')
            : t('dataProductDetails.validationUnknown')
    );
  };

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
          <p className="text-[#6B7280] text-sm">{dataProduct.access_type}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardOwnerLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.owner_name}</p>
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
          <p className="text-[#6B7280] text-sm">{scheduleInterval}</p>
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
            {dataProductTags.map((tag) => (
              <Badge
                key={tag.id}
                className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]"
              >
                {tag.name}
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
      <Card className="row-span-1 col-span-1 flex items-center">
        <div className="space-y-1">
          <p className="text-lg py-1">Data Contract Validation</p>
          <Button
            onClick={handleValidate}
            disabled={isUpdating || isTriggering}
          >
            {isUpdating || isTriggering
              ? 'Validating...'
              : 'Trigger Validation'}
          </Button>
          {status && <p className="text-sm text-gray-700 mt-2">{status}</p>}
        </div>
      </Card>

      {validationResults && (
        <Card className="col-span-3 p-4">
          <p className="text-lg font-semibold mb-3">Validation Results</p>
          <div className="space-y-2">
            {validationResults?.checks?.map((check, index) => (
              <div key={index} className="flex items-center space-x-2">
                {check.result === 'passed' ? (
                  <CheckCircleIcon className="text-green-500 w-5 h-5" />
                ) : (
                  <XCircleIcon className="text-red-500  w-5 h-5" />
                )}
                <p className="text-sm text-gray-800">{check.name}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </section>
  );
}
