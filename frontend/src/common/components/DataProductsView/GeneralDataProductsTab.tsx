import { Badge, Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { IoMdClose } from 'react-icons/io';

export default function GeneralDataProducts() {
  const { t } = useTranslation();
  return (
    <section className="grid grid-rows-2 grid-cols-3 gap-3 max-w-4xl my-3">
      <Card className=" row-span-2 col-span-1 space-y-1 m-0!">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardNameLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">Covid-19 Deaths</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardDescriptionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">
            Data product to daily retrieve the covid-19 data from the DHIS2
            System in Sudan
          </p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardAccessRoleLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">moh_sudan_role</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardOwnerLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">MoH Sudan</p>
        </div>
      </Card>
      <Card className=" row-span-2 col-span-1 flex flex-col justify-center gap-y-3">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardDataPipelineLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">covid-pipline</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardScheduleIntervalLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">@daily</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardNextExecutionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">07/01/24 00:00:00</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardTagsLabel')}
          </p>
          <div className="flex flex-wrap gap-x-1 my-1">
            <Badge className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]">
              dhis2
            </Badge>
            <Badge className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]">
              covid-19
            </Badge>
            <Badge className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]">
              sudan
            </Badge>
          </div>
        </div>
      </Card>
      <Card className=" row-span-1 col-span-1 flex items-center">
        <div>
          <p className="text-[#6B7280] text-lg">
            {t('dataProductDetails.thirdCardTotalConsumersLabel')}
          </p>
          <p className="text-black text-3xl font-bold">10 (2 direct)</p>
        </div>
      </Card>
      <Card className=" row-span-1 col-span-1 flex items-center">
        <div className="space-y-1">
          <p className="text-[#6B7280] text-base">Data Contract</p>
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
