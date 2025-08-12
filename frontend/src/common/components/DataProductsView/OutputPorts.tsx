import Image from 'next/image';
import { useTranslation } from 'react-i18next';

export default function OutputPorts() {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="text-lg font-medium py-2">
        {t('inputPorts.outputPortsInfo')}
      </h1>
      <div className="w-20 h-20 border-gray-300 border-[1px] rounded-md relative cursor-pointer my-3">
        <Image
          src={'/input-data-link.png'}
          height={60}
          width={60}
          className="mx-auto"
          alt=""
        />
        <p className="absolute bottom-0 left-6 text-gray-500">
          {t('inputPorts.link')}
        </p>
      </div>
      <div className="flex flex-row">
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.name')}
            </p>
            <p>Input 1-2</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.type')}
            </p>
            <p>S3 Bucket</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.desc')}
            </p>
            <p>Covid Number of deaths</p>
          </div>
        </div>
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">ID</p>
            <p>1212</p>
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
