import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { useRouter } from 'next/router';
import {
  ExternalLink,
  Upload,
  Download,
  Plus,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import EntityCard from '@/common/components/ui/EntityCard';
import CardActionMenu from '@/common/components/ui/CardActionMenu';
import { Status } from '@/common/components/ui/Status';

interface PipelineCardProps {
  name: string;
  checkText?: string;
  checkStatus?: string;
  created?: string;
  onUpload: () => void;
  onDownload: () => void;
  onSaveAsTemplate: () => void;
  onDelete: () => void;
  variant?: 'grid' | 'list';
}

// Pipelines report their creation time in UTC, sometimes without a zone mark.
const asUtc = (ts: string) => (/(Z|[+-]\d\d:?\d\d)$/i.test(ts) ? ts : `${ts}Z`);

export default function PipelineCard({
  name,
  checkText,
  checkStatus,
  created,
  onUpload,
  onDownload,
  onSaveAsTemplate,
  onDelete,
  variant = 'grid',
}: PipelineCardProps) {
  const { t } = useTranslation();
  const { formatDate, formatTime } = useDateFormat();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  // Mirrors HopUI.tsx's detail-page logic so the card badge and the detail
  // page never disagree: same check_status vocabulary key drives icon/color,
  // same three labels.
  const status = checkStatus || 'pending';
  const statusLabel =
    status === 'success'
      ? t('dataPipelines.validB')
      : status === 'failed'
        ? t('dataPipelines.invalidB')
        : t('dataPipelines.pendingB');
  const failureMessage =
    status === 'failed' && checkText
      ? t(`dataPipelines.checkText.${checkText}`, checkText)
      : undefined;

  const actionMenu = (
    <CardActionMenu
      onOpenChange={setMenuOpen}
      items={[
        {
          key: 'upload',
          label: t('pipeline.actions.uploadExternalFiles'),
          icon: Upload,
          onClick: onUpload,
        },
        {
          key: 'download',
          label: t('dataPipelines.download'),
          icon: Download,
          onClick: onDownload,
        },
        {
          key: 'template',
          label: t('dataPipelines.saveBtn'),
          icon: Plus,
          onClick: onSaveAsTemplate,
          disabled: checkStatus === 'failed',
        },
        {
          key: 'delete',
          label: t('buttons.delete'),
          icon: Trash2,
          onClick: onDelete,
          danger: true,
          testId: 'delete-button',
        },
      ]}
    />
  );

  const metadata = created
    ? [
        {
          label: t('dataContract.creationDate'),
          value: formatDate(asUtc(created)),
        },
        { label: t('common.at'), value: formatTime(asUtc(created)) },
      ]
    : [];

  return (
    <EntityCard
      data-testid="pipeline-card"
      variant={variant}
      className={menuOpen ? 'z-10' : ''}
      title={name}
      status={<Status status={status} label={statusLabel} />}
      metadata={metadata}
      primaryAction={{
        label: t('dataPipelines.openInHop'),
        icon: <ExternalLink className="w-4 h-4 shrink-0" />,
        onClick: () => router.push(`/pipelines/${encodeURIComponent(name)}`),
      }}
      secondaryAction={actionMenu}
    >
      {failureMessage && (
        <p
          className="flex items-center gap-1.5 text-[12.5px] text-danger"
          title={failureMessage}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate min-w-0">{failureMessage}</span>
        </p>
      )}
    </EntityCard>
  );
}
