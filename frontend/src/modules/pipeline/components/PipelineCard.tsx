import { useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { useRouter } from 'next/router';
import {
  ExternalLink,
  MoreHorizontal,
  Upload,
  Download,
  Plus,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import EntityCard from '@/common/components/ui/EntityCard';
import Button from '@/common/components/ui/Button';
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
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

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
    <div className="relative" data-action-menu ref={menuRef}>
      <Button
        variant="neutral"
        icon={MoreHorizontal}
        onClick={() => setMenuOpen((v) => !v)}
        className="flex-shrink-0"
        title="Actions"
        aria-label="Actions"
      />
      {menuOpen && (
        <div className="absolute right-0 bottom-[42px] z-10 bg-white border border-gray-200 rounded-[10px] shadow-lg py-1">
          <button
            onClick={() => {
              onUpload();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-gray-800 hover:bg-gray-50 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-primary shrink-0" />
            {t('pipeline.actions.uploadExternalFiles')}
          </button>
          <button
            onClick={() => {
              onDownload();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-gray-800 hover:bg-gray-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-primary shrink-0" />
            {t('dataPipelines.download')}
          </button>
          <button
            onClick={() => {
              onSaveAsTemplate();
              setMenuOpen(false);
            }}
            disabled={checkStatus === 'failed'}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-gray-800 hover:bg-gray-50 transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4 text-primary shrink-0" />
            {t('dataPipelines.saveBtn')}
          </button>
          <div className="h-px bg-gray-200 mx-2 my-1" />
          <button
            onClick={() => {
              onDelete();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-red-500 hover:bg-red-50 transition-colors whitespace-nowrap"
            data-testid="delete-button"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            {t('buttons.delete')}
          </button>
        </div>
      )}
    </div>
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
