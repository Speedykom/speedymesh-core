import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

interface DataContract {
  schema: string;
  location: string;
  expected_format: string;
  ingestion_method: string;
}

interface InputData {
  source: string;
  data_contract: DataContract;
}

export default function InputPorts({ InputData }: { InputData: InputData[] }) {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="text-lg font-medium py-2">{t('inputPorts.info')}</h1>
      <Link target="_blank" href={InputData[0]?.data_contract?.location}>
        <div className="w-20 h-20 border-gray-300 border-[1px] rounded-md relative cursor-pointer my-3">
          <Image
            src={'/input-data-link.svg'}
            height={60}
            width={60}
            className="mx-auto opacity-40"
            alt=""
          />
          <p className="absolute bottom-0 left-6 text-gray-500">
            {t('inputPorts.link')}
          </p>
        </div>
      </Link>
      <div className="flex flex-row">
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.name')}
            </p>
            <p>{InputData[0]?.source}</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.type')}
            </p>
            <p>{InputData[0]?.data_contract?.expected_format}</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.desc')}
            </p>
            <p>...</p>
          </div>
        </div>
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">Schema</p>
            <p>{InputData[0]?.data_contract?.schema}</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.location')}
            </p>
            <p>covid.cases</p>
          </div>
        </div>
      </div>
    </div>
  );
}
