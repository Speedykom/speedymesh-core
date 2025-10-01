import { Button, Card } from '@tremor/react';
import { useState } from 'react';
import { useGetAllTemplatesQuery } from '../pipeline';
import type { Template } from '../interface';
import { useTranslation } from 'react-i18next';
import { inter } from '@/lib/typography';
import { IoIosSearch } from 'react-icons/io';

type TemplateModalProps = {
  onSelect: (value: any) => void;
  hideModal: () => void;
};

export const TemplateModal = ({ onSelect, hideModal }: TemplateModalProps) => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Template>();
  const [searchQuery, setSearchQuery] = useState<string>(''); // Step 1
  const { data: templates } = useGetAllTemplatesQuery(searchQuery);

  const getIcon = (name: string) => {
    const icons = [
      'dhis2',
      'csv',
      'excel',
      'fhir',
      'json',
      'api',
      'postgresql',
      'sheet',
      'sormas',
      'blank',
      'parquet',
      'xml',
      'cohis',
    ];
    const checkIcon = icons.find((e) => name.toLowerCase().indexOf(e) != -1);
    const icon = checkIcon;
    switch (icon) {
      case 'dhis2':
        return './images/dhis2.png';
      case 'csv':
        return './images/csv.png';
      case 'excel':
        return './images/excel.png';
      case 'fhir':
        return './images/fhir2.png';
      case 'json':
        return './images/json.png';
      case 'api':
        return './images/api.png';
      case 'postgresql':
        return './images/postgresql.png';
      case 'sheet':
        return './images/sheet.png';
      case 'sormas':
        return './images/sormas.jpg';
      case 'parquet':
        return './images/parquet.png';
      case 'blank':
        return './images/blank.png';
      case 'xml':
        return './images/xml.png';
      case 'cohis':
        return '/images/cohis.png';
      default:
        return './images/custom.png'; // Return custom icon if no match is found
    }
  };

  const handleOk = () => {
    if (selected != undefined) {
      onSelect(selected);
      setSelected(undefined);
      hideModal();
    }
  };

  const handleCancel = () => {
    onSelect(false);
    setSelected(undefined);
    hideModal();
  };

  return (
    <div
      data-testid="template-selection-modal"
      className={`h-full w-full ${inter.className}`}
    >
      {' '}
      {/* Keep this stable element identifier. */}
      <div className="space-y-2">
        <div className="text-lg text-center font-medium text-gray-800">
          {t('dataPipelines.addDataBtn')}
        </div>
        <div className="mx-auto w-[350px] text-xs font-medium text-gray-600">
          {t('dataPipelines.largerPipelineNote')}
        </div>
        <p className="bg-green-200 px-3 py-2 rounded-md mt-3 text-xs text-primary">
          {t('dataPipelines.addPipelineNote')}
        </p>
        <div className="relative w-full text-sm mt-1 px-1">
          <input
            type="text"
            placeholder={t('dataPipelines.searchForTemplate')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="placeholder:font-light placeholder:text-xs w-full h-10 border-[1px] bg-gray-100 rounded-md p-2 pr-10 focus:outline-none focus:ring-1 focus:ring-primary transition-shadow"
          />
          <IoIosSearch
            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400"
            size={20}
          />
        </div>
      </div>
      <div
        className="grid grid-cols-2 gap-4 m-2 p-2 h-[330px] overflow-auto"
        data-testid="template-grid"
      >
        {' '}
        {/* Keep this stable element identifier. */}
        {(templates?.data || []).map((template, index) => (
          <div key={index} className="relative">
            <div style={{ zIndex: 999999 }}>
              <Card
                key={index}
                data-testid="template-card"
                title={template?.name}
                onClick={() => setSelected(template)}
                className={`cursor-pointer transition-colors duration-500 ${
                  selected?.name === template?.name ? `bg-green-200` : ``
                }`}
              >
                {' '}
                {/* Keep this stable element identifier. */}
                <div className="">
                  <p className="text-gray-800 text-[13px] text-center font-semibold whitespace-nowrap overflow-hidden">
                    {template?.name}
                  </p>
                </div>
                <div className="flex justify-center p-3">
                  <img
                    className="h-20"
                    src={getIcon(template?.name) || '/placeholder.svg'}
                    alt="icon"
                  />
                </div>
              </Card>
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-end space-x-2 py-2 b-0">
        <Button
          type="button"
          className="font-light h-[35px] px-7 text-center bg-white text-primary hover:bg-transparent"
          onClick={handleCancel}
        >
          {t('buttons.cancel')}
        </Button>
        <Button
          data-testid="continue-button"
          disabled={selected == undefined}
          onClick={handleOk}
          className="font-light px-7 text-center h-[35px]"
        >
          {t('buttons.continue')}
        </Button>
        {/* Keep this stable element identifier. */}
      </div>
    </div>
  );
};
