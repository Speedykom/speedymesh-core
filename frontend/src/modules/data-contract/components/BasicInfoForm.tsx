import React from 'react';
import { useTranslation } from 'react-i18next';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Button from '@/common/components/ui/Button';
import SegmentedControl from '@/common/components/ui/SegmentedControl';
import type { AgentAccess } from '../utils/helpers';
import { isModuleEnabled } from '@/common/utils/modules';

type DescKey = 'purpose' | 'limitations' | 'usage';

interface BasicInfoFormProps {
  formData: {
    name: string;
    description: {
      purpose: string;
      limitations: string;
      usage: string;
    };
    status: string;
  };
  onChangeName: (value: string) => void;
  onChangeStatus: (value: string) => void;
  agentAccess: AgentAccess;
  onChangeAgentAccess: (value: AgentAccess) => void;
  onChangeDescription: (key: DescKey, value: string) => void;
  readOnlyName?: boolean;
  nameInvalid?: boolean;
  nameError?: string;
  nameChecking?: boolean;
}

const STATUS_PILLS = [
  {
    value: 'draft',
    activeBg: '#F3F4F6',
    activeColor: '#1E2939',
    activeBorder: '#1E2939',
  },
  {
    value: 'active',
    activeBg: '#DCFCE7',
    activeColor: 'rgb(var(--color-primary))',
    activeBorder: 'rgb(var(--color-primary))',
  },
  {
    value: 'deprecated',
    activeBg: '#FEF3C7',
    activeColor: '#D97706',
    activeBorder: '#D97706',
  },
];

export const BasicInfoForm: React.FC<BasicInfoFormProps> = ({
  formData,
  onChangeName,
  onChangeStatus,
  agentAccess,
  onChangeAgentAccess,
  onChangeDescription,
  readOnlyName = false,
  nameInvalid = false,
  nameError = '',
  nameChecking = false,
}) => {
  const { t } = useTranslation();
  const statusLabels: Record<string, string> = {
    draft: t('dataContract.addDataContract.status.draft'),
    active: t('dataContract.addDataContract.status.active'),
    deprecated: t('dataContract.addDataContract.status.deprecated'),
  };

  const DESC_FIELDS: { key: DescKey; label: string; placeholder: string }[] = [
    {
      key: 'purpose',
      label: t('dataContract.addDataContract.labels.purpose'),
      placeholder: t('dataContract.addDataContract.placeholders.purpose') || '',
    },
    {
      key: 'limitations',
      label: t('dataContract.addDataContract.labels.limitations'),
      placeholder:
        t('dataContract.addDataContract.placeholders.limitations') || '',
    },
    {
      key: 'usage',
      label: t('dataContract.addDataContract.labels.usage'),
      placeholder: t('dataContract.addDataContract.placeholders.usage') || '',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Name + Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Contract Name */}
        <Input
          type="text"
          label={t('dataContract.addDataContract.labels.dataContractName')}
          required
          value={formData.name}
          onChange={(e) => onChangeName(e.target.value)}
          placeholder={
            t('dataContract.addDataContract.placeholders.contractName') || ''
          }
          data-testid="dc-name"
          readOnly={readOnlyName}
          error={nameInvalid ? nameError : undefined}
          hint={
            nameChecking && !nameInvalid && !!formData.name?.trim()
              ? t('common.checking')
              : undefined
          }
          inputClassName={
            readOnlyName ? 'bg-gray-100 text-muted cursor-not-allowed' : ''
          }
        />

        {/* Status pills */}
        <div data-testid="dc-status">
          <label className="block text-[13px] font-medium text-ink mb-1.5">
            {t('dataContract.addDataContract.labels.contractStatus')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <div className="flex gap-2 h-[38px] items-center">
            {STATUS_PILLS.map((s) => {
              const isSelected = formData.status === s.value;
              return (
                <Button
                  key={s.value}
                  variant="neutral"
                  onClick={() => onChangeStatus(s.value)}
                  data-testid={`dc-status-${s.value}`}
                  aria-pressed={isSelected}
                  style={
                    isSelected
                      ? {
                          backgroundColor: s.activeBg,
                          color: s.activeColor,
                          borderColor: s.activeBorder,
                        }
                      : undefined
                  }
                  className="flex-1"
                >
                  {statusLabels[s.value]}
                </Button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Only the MCP resolver reads a contract's agent access (SPEED-1357);
          where MCP is off it can never take effect (SPEED-2047). */}
      {isModuleEnabled('mcp') && (
        <div className="pt-1" data-testid="dc-agent-access">
          <p className="text-[13px] font-medium text-ink mb-1.5">
            {t('dataContract.agentAccess.label')}
          </p>
          <SegmentedControl<AgentAccess>
            options={[
              {
                value: 'allowed',
                label: t('dataContract.agentAccess.options.allowed'),
              },
              {
                value: 'denied',
                label: t('dataContract.agentAccess.options.denied'),
              },
            ]}
            value={agentAccess}
            onChange={onChangeAgentAccess}
            aria-label={t('dataContract.agentAccess.label')}
            className="w-full [&>button]:flex-1 [&>button]:self-stretch"
          />
          <p className="mt-2 text-[12px] leading-4 text-muted">
            {t('dataContract.agentAccess.help')}
          </p>
        </div>
      )}

      {/* Description */}
      <div className="space-y-4 pt-1" data-testid="dc-description">
        <p className="text-[13px] font-medium text-ink">
          {t('dataContract.addDataContract.sections.description')}{' '}
          <span className="text-red-500">*</span>
        </p>
        {DESC_FIELDS.map((field) => (
          <Textarea
            key={field.key}
            label={field.label}
            value={formData.description[field.key]}
            onChange={(e) => onChangeDescription(field.key, e.target.value)}
            placeholder={field.placeholder}
            data-testid={`dc-desc-${field.key}`}
          />
        ))}
      </div>
    </div>
  );
};
