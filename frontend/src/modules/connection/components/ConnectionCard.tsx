import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRelativeTime } from '@/common/utils/datetime';
import {
  AlertCircle,
  Copy,
  MoreHorizontal,
  Pencil,
  PlugZap,
  Trash2,
  Workflow,
} from 'lucide-react';
import EntityCard from '@/common/components/ui/EntityCard';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';
import { Connection } from '../interface';
import { healthOf } from '../utils/fields';
import SourceMark from './SourceMark';

interface ConnectionCardProps {
  connection: Connection;
  variant?: 'grid' | 'list';
  testing?: boolean;
  onTest: () => void;
  onEdit: () => void;
  /** Shown when the user may create connections: start a new one like this. */
  onDuplicate?: () => void;
  onDelete: () => void;
  /** Shown when the user may create pipelines. */
  onCreatePipeline?: () => void;
}

// "3 hours ago" reads faster than a full date and time on a card.
const formatDate = (iso: string | null, locale: string) =>
  iso ? formatRelativeTime(iso, locale) : null;

export default function ConnectionCard({
  connection,
  variant = 'grid',
  testing = false,
  onTest,
  onEdit,
  onDuplicate,
  onDelete,
  onCreatePipeline,
}: ConnectionCardProps) {
  const { t, i18n } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const health = healthOf(connection.lastTest);
  const statusLabel = {
    success: t('connections.status.connected'),
    failed: t('connections.status.failing'),
    unknown: t('connections.status.notTested'),
  }[health];

  const scopeLabel =
    connection.scope === 'team'
      ? t('connections.scope.teamNamed', { team: connection.teamName })
      : t('connections.scope.onlyMe');

  const actionMenu = (
    <div className="relative" data-action-menu ref={menuRef}>
      <Button
        variant="neutral"
        icon={MoreHorizontal}
        onClick={() => setMenuOpen((v) => !v)}
        className="flex-shrink-0"
        title={t('connections.card.actions')}
        aria-label={t('connections.card.actions')}
      />
      {menuOpen && (
        <div className="absolute right-0 bottom-[42px] z-10 bg-white border border-tremor-border rounded-[10px] shadow-lg py-1">
          {onCreatePipeline && (
            <button
              onClick={() => {
                onCreatePipeline();
                setMenuOpen(false);
              }}
              className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-ink hover:bg-gray-50 transition-colors whitespace-nowrap"
            >
              <Workflow className="w-4 h-4 text-primary shrink-0" />
              {t('connections.card.createPipeline')}
            </button>
          )}
          <button
            onClick={() => {
              onEdit();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-ink hover:bg-gray-50 transition-colors whitespace-nowrap"
          >
            <Pencil className="w-4 h-4 text-primary shrink-0" />
            {t('connections.card.edit')}
          </button>
          {onDuplicate && (
            <button
              onClick={() => {
                onDuplicate();
                setMenuOpen(false);
              }}
              className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-ink hover:bg-gray-50 transition-colors whitespace-nowrap"
              data-testid="connection-duplicate"
            >
              <Copy className="w-4 h-4 text-primary shrink-0" />
              {t('connections.card.duplicate')}
            </button>
          )}
          <div className="h-px bg-tremor-border mx-2 my-1" />
          <button
            onClick={() => {
              onDelete();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-danger hover:bg-danger/10 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            {t('buttons.delete')}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <EntityCard
      data-testid="connection-card"
      variant={variant}
      className={[
        menuOpen ? 'z-10' : '',
        health === 'failed' ? 'border-danger/60' : '',
      ].join(' ')}
      title={connection.name}
      status={<Status status={health} label={statusLabel} />}
      metadata={[
        {
          label: t('connections.card.access'),
          value: scopeLabel,
        },
        {
          label: t('connections.card.usedBy'),
          value:
            connection.usedBy === 1
              ? t('connections.card.pipelineCountOne', { count: 1 })
              : t('connections.card.pipelineCountMany', {
                  count: connection.usedBy,
                }),
        },
        {
          label: t('connections.card.lastTested'),
          value:
            formatDate(connection.lastTest.at, i18n.language) ??
            t('connections.card.never'),
        },
      ]}
      primaryAction={{
        label: testing
          ? t('connections.actions.testing')
          : t('connections.actions.test'),
        icon: <PlugZap className="w-4 h-4 shrink-0" />,
        onClick: onTest,
      }}
      secondaryAction={actionMenu}
    >
      <div className="flex items-center gap-3 min-w-0">
        <SourceMark type={connection.type} />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">
            {connection.typeLabel}
          </p>
          <p
            className="text-[12.5px] text-tremor-content truncate"
            title={connection.summary}
          >
            {connection.summary}
          </p>
        </div>
      </div>
      {health === 'failed' && connection.lastTest.message && (
        <p
          className="flex items-start gap-1.5 text-[12.5px] text-danger"
          title={connection.lastTest.message}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="line-clamp-2 min-w-0">
            {connection.lastTest.message}
          </span>
        </p>
      )}
    </EntityCard>
  );
}
