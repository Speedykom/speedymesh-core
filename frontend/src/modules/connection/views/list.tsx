import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Plug, Plus } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useTourWindow } from '@/common/components/tour/useTourWindow';
import { useErrorFlash } from '@/common/hooks/use-error-flash';
import { usePermission } from '@/common/hooks/use-permission';
import {
  useDeleteConnectionMutation,
  useListConnectionsQuery,
  useTestConnectionMutation,
} from '../connection';
import { Connection } from '../interface';
import { healthOf } from '../utils/fields';
import ConnectionCard from '../components/ConnectionCard';
import ConnectionFormModal from '../components/ConnectionFormModal';
import { CreatePipelineModal } from '@/modules/pipeline/views/CreatePipelineModal';

type Filter = 'all' | 'mine' | 'attention' | `team:${string}`;

export default function ConnectionsList({ header }: { header?: ReactNode }) {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data, isLoading, refetch } = useListConnectionsQuery();
  const [deleteConnection] = useDeleteConnectionMutation();
  const [testConnection] = useTestConnectionMutation();

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [formOpen, setFormOpen] = useState(false);
  // The tour can open the add window itself, and ends a walkthrough of it
  // when it is saved or closed.
  const tourWindow = useTourWindow('add-data-source');
  const [editing, setEditing] = useState<Connection | null>(null);
  // The connection a new one is being copied from, if any.
  const [duplicating, setDuplicating] = useState<Connection | null>(null);
  const [toDelete, setToDelete] = useState<Connection | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  // The connection a new pipeline is being created from, if any.
  const [pipelineFrom, setPipelineFrom] = useState<Connection | null>(null);
  const [notice, setNotice] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();

  const connections = useMemo(() => data?.connections ?? [], [data]);
  const teams = useMemo(() => data?.teams ?? [], [data]);

  const show = (variant: 'success' | 'error', message: string) => {
    setNotice({ variant, message });
    if (variant === 'error') triggerFlash();
  };

  const counts = {
    all: connections.length,
    mine: connections.filter((c) => c.scope === 'user').length,
    attention: connections.filter((c) => healthOf(c.lastTest) === 'failed')
      .length,
  };

  const visible = connections.filter((c) => {
    if (filter === 'mine' && c.scope !== 'user') return false;
    if (filter === 'attention' && healthOf(c.lastTest) !== 'failed')
      return false;
    if (filter.startsWith('team:') && c.teamId !== filter.slice(5))
      return false;
    const query = search.trim().toLowerCase();
    return (
      !query ||
      [c.name, c.typeLabel, c.summary, c.teamName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  });

  const tabs = [
    { key: 'all', label: t('connections.filters.all'), count: counts.all },
    { key: 'mine', label: t('connections.filters.mine'), count: counts.mine },
    ...teams.map((team) => ({
      key: `team:${team.id}`,
      label: team.name,
      count: connections.filter((c) => c.teamId === team.id).length,
    })),
    {
      key: 'attention',
      label: t('connections.filters.attention'),
      count: counts.attention,
    },
  ];

  const runTest = async (connection: Connection) => {
    setTestingId(connection.id);
    try {
      const result = await testConnection({ id: connection.id }).unwrap();
      show(
        result.ok ? 'success' : 'error',
        `${connection.name}: ${result.message}`
      );
    } catch (e: any) {
      show('error', e?.data?.message || t('connections.form.testFailed'));
    } finally {
      setTestingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteConnection(toDelete.id).unwrap();
      show('success', t('connections.delete.done', { name: toDelete.name }));
    } catch (e: any) {
      const pipelines: string[] = e?.data?.pipelines ?? [];
      show(
        'error',
        pipelines.length
          ? t('connections.delete.inUse', {
              name: toDelete.name,
              pipelines: pipelines.join(', '),
            })
          : e?.data?.message || t('connections.delete.failed')
      );
    } finally {
      setToDelete(null);
    }
  };

  const openNew = () => {
    setEditing(null);
    setDuplicating(null);
    setFormOpen(true);
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      );
    }
    if (connections.length === 0) {
      return (
        <EmptyState
          icon={Plug}
          title={t('connections.empty.title')}
          description={t('connections.empty.description')}
        />
      );
    }
    if (visible.length === 0) {
      return (
        <EmptyState
          icon={Plug}
          title={t('connections.empty.noMatch')}
          description={t('connections.empty.tryOther')}
        />
      );
    }
    return (
      <div
        className={
          viewMode === 'grid'
            ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
            : 'flex flex-col gap-3'
        }
        data-testid="connections-grid"
      >
        {visible.map((connection) => (
          <ConnectionCard
            key={connection.id}
            connection={connection}
            variant={viewMode}
            testing={testingId === connection.id}
            onTest={() => runTest(connection)}
            onDuplicate={
              hasPermission('pipeline:add')
                ? () => {
                    setEditing(null);
                    setDuplicating(connection);
                    setFormOpen(true);
                  }
                : undefined
            }
            onEdit={() => {
              setDuplicating(null);
              setEditing(connection);
              setFormOpen(true);
            }}
            onDelete={() => setToDelete(connection)}
            onCreatePipeline={
              hasPermission('pipeline:add')
                ? () => setPipelineFrom(connection)
                : undefined
            }
          />
        ))}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      {header ? (
        <>
          {header}
          <p className="text-sm text-gray-500 -mt-2">
            {t('connections.subtitle')}
          </p>
        </>
      ) : (
        <PageHeading
          title={t('connections.title')}
          subtitle={t('connections.subtitle')}
          className="mb-0"
        />
      )}

      {notice && (
        <InlineAlert
          key={notice.variant === 'error' ? flashKey : undefined}
          variant={notice.variant}
          message={notice.message}
          onDismiss={() => setNotice(null)}
          className={notice.variant === 'error' ? flashClassName : undefined}
        />
      )}

      {counts.attention > 0 && filter !== 'attention' && (
        <div className="flex flex-wrap items-center gap-3">
          <InlineAlert
            variant="warning"
            message={t('connections.attentionBanner', {
              count: counts.attention,
            })}
            data-testid="connections-attention-banner"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFilter('attention')}
          >
            {t('connections.attentionShow')}
          </Button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('connections.search')}
        />
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full sm:w-auto">
          {hasPermission('pipeline:add') && (
            <Button
              variant="primary"
              size="lg"
              icon={Plus}
              onClick={openNew}
              className="w-full sm:w-auto"
              data-testid="new-connection-button"
            >
              {t('connections.actions.new')}
            </Button>
          )}
          {connections.length > 0 && (
            <FilterPanel
              className="w-full sm:w-auto"
              activeCount={filter === 'all' ? 0 : 1}
              onClear={() => setFilter('all')}
              label={t('connections.filters.label')}
              clearLabel={t('buttons.clear')}
              sections={[
                {
                  type: 'radio-list',
                  label: t('connections.filters.label'),
                  value: filter,
                  onChange: (v) => setFilter(v as Filter),
                  options: tabs.map(({ key, label, count }) => ({
                    value: key,
                    label,
                    count,
                  })),
                },
              ]}
            />
          )}
          <div className="w-full sm:w-auto">
            <GridListToggle value={viewMode} onChange={setViewMode} stretch />
          </div>
        </div>
      </div>

      {renderBody()}

      <CreatePipelineModal
        isOpen={pipelineFrom !== null}
        onClose={() => setPipelineFrom(null)}
        refetch={refetch}
        initialConnection={pipelineFrom ?? undefined}
        onSuccess={() =>
          show(
            'success',
            t('connections.card.pipelineCreated', {
              name: pipelineFrom?.name ?? '',
            })
          )
        }
      />

      <ConnectionFormModal
        isOpen={formOpen || tourWindow.shown}
        onClose={() => {
          // The tour opened it and closes it when it moves on.
          if (tourWindow.shown) return;
          setFormOpen(false);
          tourWindow.end();
        }}
        connection={editing}
        template={duplicating}
        teams={teams}
        onCreatePipeline={
          hasPermission('pipeline:add')
            ? (created) => setPipelineFrom(created)
            : undefined
        }
        onSaved={(saved) => {
          tourWindow.end();
          const tested = saved.lastTest.ok;
          show(
            tested === false ? 'error' : 'success',
            tested === false
              ? t('connections.form.savedButFailing', {
                  name: saved.name,
                  message: saved.lastTest.message,
                })
              : t('connections.form.saved', { name: saved.name })
          );
        }}
      />

      {toDelete && (
        <ConfirmationModal
          variant="danger"
          title={t('connections.delete.title', { name: toDelete.name })}
          message={t('connections.delete.message')}
          confirmLabel={t('buttons.delete')}
          onConfirm={confirmDelete}
          onClose={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
