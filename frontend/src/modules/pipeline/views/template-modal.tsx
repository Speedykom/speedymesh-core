import { useState } from 'react';
import { useGetAllTemplatesQuery } from '../pipeline';
import type { Template } from '../interface';
import { useTranslation } from 'react-i18next';
import { branding } from '@/common/config/branding';
import {
  Search,
  FilePlus,
  BarChart3,
  FileText,
  Table2,
  Heart,
  Globe,
  Database,
  LayoutGrid,
  Shield,
  AlignJustify,
  Code2,
  Building2,
  Workflow,
  Info,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type TemplateModalProps = {
  onSelect: (value: any) => void;
  hideModal: () => void;
};

type TemplateConfig = {
  Icon: LucideIcon;
  bg: string;
  color: string;
  description: string;
};

const getTemplateConfig = (name: string): TemplateConfig => {
  const lower = name.toLowerCase();
  if (lower.includes('blank'))
    return {
      Icon: FilePlus,
      bg: '#f3f4f6',
      color: '#6b7280',
      description: 'Start from scratch',
    };
  if (lower.includes('dhis2'))
    return {
      Icon: BarChart3,
      bg: '#fff7ed',
      color: '#f97316',
      description: 'DHIS2 data integration',
    };
  if (lower.includes('csv'))
    return {
      Icon: FileText,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: 'Import from CSV file',
    };
  if (lower.includes('excel'))
    return {
      Icon: Table2,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: 'Excel spreadsheet',
    };
  if (lower.includes('fhir'))
    return {
      Icon: Heart,
      bg: '#fdf4ff',
      color: '#a855f7',
      description: 'FHIR health data',
    };
  if (lower.includes('json'))
    return {
      Icon: Code2,
      bg: '#f5f3ff',
      color: '#8b5cf6',
      description: 'JSON data format',
    };
  if (lower.includes('api'))
    return {
      Icon: Globe,
      bg: '#ecfdf5',
      color: '#10b981',
      description: 'REST API endpoint',
    };
  if (lower.includes('postgresql') || lower.includes('postgres'))
    return {
      Icon: Database,
      bg: '#f0f9ff',
      color: '#0ea5e9',
      description: 'PostgreSQL database',
    };
  if (lower.includes('sheet'))
    return {
      Icon: LayoutGrid,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: 'Import from Google Sheets',
    };
  if (lower.includes('sormas'))
    return {
      Icon: Shield,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: 'SORMAS disease data',
    };
  if (lower.includes('parquet'))
    return {
      Icon: AlignJustify,
      bg: '#fffbeb',
      color: '#f59e0b',
      description: 'Parquet file format',
    };
  if (lower.includes('xml'))
    return {
      Icon: Code2,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: 'XML data format',
    };
  if (lower.includes('cohis'))
    return {
      Icon: Building2,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: 'COHIS integration',
    };
  return {
    Icon: Workflow,
    bg: '#eff6ff',
    color: '#3b82f6',
    description: 'Custom pipeline',
  };
};

export const TemplateModal = ({ onSelect, hideModal }: TemplateModalProps) => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Template>();
  const [searchQuery, setSearchQuery] = useState('');
  const { data: templates } = useGetAllTemplatesQuery(searchQuery);

  const handleOk = () => {
    if (selected !== undefined) {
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

  // COHIS is a deployment-specific integration; hide its template unless the
  // feature flag is enabled for this deployment.
  const templateList = (templates?.data || []).filter(
    (template) =>
      branding.features.cohis || !template.name.toLowerCase().includes('cohis')
  );

  return (
    <div data-testid="template-selection-modal" className="flex flex-col gap-4">
      {/* Keep this stable element identifier. */}

      {/* Header */}
      <div className="flex flex-col gap-1 pb-4 border-b border-[#e5e7eb]">
        <h2 className="text-[20px] font-semibold text-[#1f2937] leading-7">
          {t('dataPipelines.addDataBtn')}
        </h2>
        <p className="text-[13px] text-[#6b7280] leading-5">
          {t('dataPipelines.addPipelineNote')}
        </p>
      </div>

      {/* Note bar */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-[#f0fdf4] border border-[#bbf7d0] rounded-[10px]">
        <Info className="w-4 h-4 text-[#166534] shrink-0" />
        <p className="text-[13px] text-[#166534] leading-5">
          {t('dataPipelines.addPipelineNote')}
        </p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#9ca3af] pointer-events-none" />
        <input
          type="text"
          placeholder={t('dataPipelines.searchForTemplate')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-[42px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
        />
      </div>

      {/* Template grid */}
      <div
        className="grid grid-cols-2 gap-3 overflow-y-auto"
        style={{ maxHeight: '300px' }}
        data-testid="template-grid"
      >
        {/* Keep this stable element identifier. */}
        {templateList.length === 0 && (
          <div className="col-span-2 flex flex-col items-center justify-center py-10 text-[#9ca3af]">
            <Workflow className="w-10 h-10 mb-3 opacity-40" />
            <p className="text-[14px]">
              {t('dataPipelines.searchForTemplate')}
            </p>
          </div>
        )}
        {templateList.map((template, index) => {
          const { Icon, bg, color, description } = getTemplateConfig(
            template.name
          );
          const isSelected = selected?.name === template.name;
          return (
            <button
              key={index}
              data-testid="template-card"
              onClick={() => setSelected(template)}
              className={`flex flex-col items-center gap-3 p-5 rounded-[14px] border transition-all cursor-pointer ${
                isSelected
                  ? 'border-primary bg-primary-50 shadow-sm'
                  : 'border-[#e5e7eb] bg-white hover:border-primary/50 hover:bg-gray-50'
              }`}
            >
              {/* Keep this stable element identifier. */}
              <div
                className="w-14 h-14 rounded-[12px] flex items-center justify-center shrink-0"
                style={{ backgroundColor: isSelected ? '#dcfce7' : bg }}
              >
                <Icon
                  className="w-7 h-7"
                  style={{
                    color: isSelected ? 'rgb(var(--color-primary))' : color,
                  }}
                />
              </div>
              <div className="flex flex-col items-center gap-1 w-full">
                <p className="text-[13px] font-semibold text-[#1f2937] text-center leading-4 break-all line-clamp-2">
                  {template.name}
                </p>
                <p className="text-[12px] text-[#9ca3af] text-center leading-4">
                  {description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e5e7eb]">
        <button
          type="button"
          onClick={handleCancel}
          className="h-[38px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#6b7280] hover:bg-gray-50 hover:text-[#1f2937] transition-colors"
        >
          {t('buttons.cancel')}
        </button>
        <button
          data-testid="continue-button"
          disabled={selected === undefined}
          onClick={handleOk}
          className="h-[38px] px-5 rounded-[10px] bg-primary text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:bg-primary-hover"
        >
          {/* Keep this stable element identifier. */}
          {t('buttons.continue')}
        </button>
      </div>
    </div>
  );
};
