import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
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
  onDelete: () => void;
  /** Shown when the user may create pipelines. */
  onCreatePipeline?: () => void;
}

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : null;

export default function ConnectionCard({
  connection,
  variant = 'grid',
  testing = false,
  onTest,
  onEdit,
  onDelete,
  onCreatePipeline,
}: ConnectionCardProps) {
  const { t } = useTranslation();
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
            formatDate(connection.lastTest.at) ?? t('connections.card.never'),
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
