import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRelativeTime } from '@/common/utils/datetime';
import {
  AlertCircle,
  Copy,
  Pencil,
  PlugZap,
  Trash2,
  Workflow,
} from 'lucide-react';
import EntityCard from '@/common/components/ui/EntityCard';
import CardActionMenu from '@/common/components/ui/CardActionMenu';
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
    <CardActionMenu
      label={t('connections.card.actions')}
      onOpenChange={setMenuOpen}
      items={[
        ...(onCreatePipeline
          ? [
              {
                key: 'pipeline',
                label: t('connections.card.createPipeline'),
                icon: Workflow,
                onClick: onCreatePipeline,
              },
            ]
          : []),
        {
          key: 'edit',
          label: t('connections.card.edit'),
          icon: Pencil,
          onClick: onEdit,
        },
        ...(onDuplicate
          ? [
              {
                key: 'duplicate',
                label: t('connections.card.duplicate'),
                icon: Copy,
                onClick: onDuplicate,
                testId: 'connection-duplicate',
              },
            ]
          : []),
        {
          key: 'delete',
          label: t('buttons.delete'),
          icon: Trash2,
          onClick: onDelete,
          danger: true,
        },
      ]}
    />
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
