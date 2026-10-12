import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { lineageImpactLabel } from '@/modules/data-product/utils/lineage-impact';
import {
  ArrowUpRight,
  BarChart3,
  Clock3,
  Cog,
  Database,
  FileInput,
  Globe,
  LayoutDashboard,
  Package,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Avatar } from '@/common/components/ui/Avatar';
import { Status } from '@/common/components/ui/Status';
import { formatDateTime } from '@/common/utils/datetime';
import type {
  LineageGraph,
  LineageGraphNode,
} from '@/modules/data-product/interface';
import { branding } from '@/common/config/branding';
import {
  NODE_KINDS,
  fallbackMessage,
  keepCanvasState,
  layoutLineage,
  lineageNodeKind,
  lineageNodeLane,
  lineageNodeTitle,
  lineagePlatformLabel,
  contractChipTitle,
  presentLineage,
  presentationEdgeId,
  relatedIds,
  scheduleBadge,
  taskHandleId,
  type LineageNodeIcon,
  type LineageNodeKind,
  type PipelineAttachment,
  type PortAttachment,
} from '@/modules/data-product/utils/lineage-layout';

const LAYOUT = {
  laneGap: 56,
  rowGap: 24,
  headerHeight: 56,
};

const PLATFORM_IMAGES: Partial<Record<LineageNodeIcon, string>> = {
  airflow: '/apache-airflow.png',
  minio: '/minio-light.png',
  clickhouse: '/clickhouse.png',
};

const ICONS: Partial<Record<LineageNodeIcon, LucideIcon>> = {
  source: Globe,
  task: Cog,
  database: Database,
  port: FileInput,
  contract: ShieldCheck,
  product: Package,
  chart: BarChart3,
  dashboard: LayoutDashboard,
};

const STATUS_DOT: Record<string, string> = {
  ok: 'bg-success-muted',
  removed: 'bg-danger',
  awaiting_first_run: 'bg-warning',
  not_catalogued: 'bg-secondary-300',
  unknown: 'bg-secondary-300',
};

const STATUS_PILL: Record<string, string> = {
  ok: 'success',
  removed: 'error',
  awaiting_first_run: 'pending',
  not_catalogued: 'unknown',
  unknown: 'unknown',
};

const CONTRACT_TONE: Record<string, string> = {
  active: 'border-success-muted/30 bg-success-muted/10 text-success-muted',
  deprecated: 'border-warning/30 bg-warning/10 text-warning-hover',
  draft: 'border-secondary-200 bg-secondary-100 text-secondary-700',
};

const VALIDATION_TONE: Record<string, string> = {
  passed: 'text-success-muted',
  failed: 'text-danger',
};

const platformLabel = (platform: string) =>
  lineagePlatformLabel(platform, branding.appName);

function ApacheHopLogo({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label={label}>
      {/* Theme tokens only, so the mark follows the deployment's colours. */}
      <path
        d="M5 7.25 12 3l7 4.25v9.5L12 21l-7-4.25v-9.5Z"
        className="fill-primary"
      />
      <path
        d="M8 8.2v7.6M16 8.2v7.6M8 12h8"
        fill="none"
        className="stroke-white"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="8" cy="8.2" r="1.25" className="fill-warning" />
      <circle cx="16" cy="15.8" r="1.25" className="fill-warning" />
    </svg>
  );
}

function ToolLogo({
  node,
  icon,
}: {
  node: LineageGraphNode;
  icon?: LineageNodeIcon;
}) {
  const { t } = useTranslation();
  const resolved = icon ?? NODE_KINDS[lineageNodeKind(node)].icon;
  const label =
    resolved === 'hop'
      ? t('dataProductDetails.lineage.graph.tools.apacheHop')
      : resolved === 'contract'
        ? t('dataProductDetails.lineage.graph.tools.contract')
        : platformLabel(node.platform);
  const image = PLATFORM_IMAGES[resolved];
  if (image) {
    return (
      <Image
        src={image}
        alt={label}
        width={20}
        height={20}
        className="object-contain"
        unoptimized
      />
    );
  }
  if (resolved === 'hop') return <ApacheHopLogo label={label} />;
  const Icon = ICONS[resolved] ?? Database;
  return <Icon className="h-[18px] w-[18px]" aria-hidden />;
}

type ShapeData = {
  node: LineageGraphNode;
  kind: LineageNodeKind;
  width: number;
  height: number;
  dimmed: boolean;
  selected: boolean;
  statusLabel: string;
  noOwner: string;
  ports: PortAttachment[];
  pipeline?: PipelineAttachment;
  selectNode: (id: string) => void;
};

function ShapeHandles({ kind }: { kind: LineageNodeKind }) {
  const handles = NODE_KINDS[kind].handles;
  return (
    <>
      {handles.target && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-primary-400"
        />
      )}
      {handles.source && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-primary-400"
        />
      )}
    </>
  );
}

function StatusDot({ data }: { data: ShapeData }) {
  return (
    <span
      className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[data.node.status] ?? STATUS_DOT.not_catalogued}`}
      title={data.statusLabel}
      aria-label={data.statusLabel}
    />
  );
}

function shapeClass(data: ShapeData, base: string) {
  return `${base} cursor-pointer text-left shadow-sm transition-opacity ${
    data.selected
      ? 'border-primary ring-2 ring-primary-100'
      : 'border-hairline hover:border-primary-300'
  } ${data.dimmed ? 'opacity-40' : 'opacity-100'}`;
}

function shapeAttributes(data: ShapeData) {
  return {
    'data-testid': 'lineage-card',
    'data-lane': lineageNodeLane(data.node),
    'data-type': data.node.type,
    'data-subtype': data.node.subtype ?? undefined,
    'data-node-id': data.node.id,
    'data-kind': data.kind,
  };
}

function SourceShape({ data }: NodeProps<Node<ShapeData>>) {
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'flex items-center gap-2 rounded-full border bg-white px-3'
      )}
      {...shapeAttributes(data)}
    >
      <ShapeHandles kind={data.kind} />
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary">
        <ToolLogo node={data.node} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink">
          {lineageNodeTitle(data.node)}
        </span>
        <span className="block truncate text-[10px] text-muted">
          {platformLabel(data.node.platform)}
        </span>
      </span>
      <StatusDot data={data} />
    </div>
  );
}

function PipelineShape({ data }: NodeProps<Node<ShapeData>>) {
  const { t } = useTranslation();
  const schedule = scheduleBadge(data.pipeline?.schedule);
  const transformCount = data.node.hop?.transform_count ?? 0;
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'relative rounded-2xl border bg-white px-3 py-3'
      )}
      {...shapeAttributes(data)}
    >
      <ShapeHandles kind={data.kind} />
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
          <ToolLogo node={data.node} />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-[13px] font-semibold text-ink"
            title={lineageNodeTitle(data.node)}
          >
            {lineageNodeTitle(data.node)}
          </p>
          <p className="truncate text-[11px] text-muted">
            {NODE_KINDS[data.kind].summary === 'tasks'
              ? t('dataProductDetails.lineage.graph.pipelineTasks', {
                  count: data.pipeline?.tasks.length ?? 0,
                })
              : `${t('dataProductDetails.lineage.graph.hop')} · ${t(
                  'dataProductDetails.lineage.graph.transformCount',
                  { count: transformCount }
                )}`}
          </p>
        </div>
        <StatusDot data={data} />
      </div>
      <button
        type="button"
        className="nodrag nopan mt-2 flex max-w-full items-center gap-1.5 rounded-full border border-primary-100 bg-primary-50 px-2 py-1 text-[10px] font-medium text-primary hover:border-primary-300"
        data-testid="lineage-schedule-badge"
        title={
          data.pipeline?.flow ? lineageNodeTitle(data.pipeline.flow) : undefined
        }
        onClick={(event) => {
          event.stopPropagation();
          data.selectNode(data.pipeline?.flow?.id ?? data.node.id);
        }}
      >
        <Image
          src="/apache-airflow.png"
          alt="Airflow"
          width={14}
          height={14}
          className="object-contain"
          unoptimized
        />
        <Clock3 className="h-3 w-3" aria-hidden />
        <span className="truncate">
          {schedule.kind === 'scheduled'
            ? schedule.value
            : t(
                schedule.kind === 'manual'
                  ? 'dataProductDetails.lineage.graph.manualSchedule'
                  : 'dataProductDetails.lineage.graph.unknownSchedule'
              )}
        </span>
      </button>
      {!!data.pipeline?.tasks.length && (
        <div className="mt-2 space-y-1" data-testid="lineage-task-chips">
          {data.pipeline.tasks.map((task) => (
            <button
              key={task.id}
              type="button"
              className="nodrag nopan relative flex h-6 w-full items-center gap-1.5 rounded-md border border-hairline bg-secondary-50 px-2 text-[10px] text-secondary-700 hover:border-primary-200"
              data-testid="lineage-task-chip"
              onClick={(event) => {
                event.stopPropagation();
                data.selectNode(task.id);
              }}
            >
              {/* The chip's own edges: what this task reads and writes, not the card's. */}
              <Handle
                id={taskHandleId(task.id)}
                type="target"
                position={Position.Left}
                className="!-left-[17px] !h-2 !w-2 !border-0 !bg-secondary-300"
              />
              <Cog className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">{lineageNodeTitle(task)}</span>
              <Handle
                id={taskHandleId(task.id)}
                type="source"
                position={Position.Right}
                className="!-right-[17px] !h-2 !w-2 !border-0 !bg-secondary-300"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StorageShape({ data }: NodeProps<Node<ShapeData>>) {
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'relative flex items-center gap-2 overflow-hidden rounded-[22px] border bg-white px-3 pt-2'
      )}
      {...shapeAttributes(data)}
    >
      <ShapeHandles kind={data.kind} />
      <span className="pointer-events-none absolute inset-x-2 top-1 h-2 rounded-[50%] border border-hairline bg-secondary-50" />
      <span className="z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary-50">
        <ToolLogo node={data.node} />
      </span>
      <span className="z-[1] min-w-0 flex-1">
        <span
          className="block truncate text-xs font-semibold text-ink"
          title={lineageNodeTitle(data.node)}
        >
          {lineageNodeTitle(data.node)}
        </span>
        <span className="block truncate text-[10px] text-muted">
          {platformLabel(data.node.platform)}
        </span>
      </span>
      <StatusDot data={data} />
    </div>
  );
}

function ContractChip({ contract }: { contract: LineageGraphNode }) {
  const { t, i18n } = useTranslation();
  const detail = contract.contract;
  if (!detail) return null;
  const validation = detail.last_validation;
  const status = t(
    `dataProductDetails.lineage.graph.contractStatus.${detail.status}`,
    { defaultValue: detail.status }
  );
  const validationLabel = validation
    ? `${t(`dataProductDetails.lineage.graph.validation.${validation.result}`, {
        defaultValue: validation.result,
      })} · ${formatDateTime(validation.time, i18n.language)}`
    : t('dataProductDetails.lineage.graph.details.none');
  return (
    <span
      className="flex min-w-0 items-center gap-1.5"
      data-testid="lineage-contract-chip"
      title={contractChipTitle(
        contract,
        branding.appName,
        status,
        validationLabel
      )}
    >
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${
          CONTRACT_TONE[detail.status] ?? CONTRACT_TONE.draft
        }`}
      >
        <ShieldCheck className="h-2.5 w-2.5" aria-hidden />
        {status}
      </span>
      <span
        className={`truncate text-[9px] ${
          VALIDATION_TONE[validation?.result ?? ''] ?? 'text-muted'
        }`}
      >
        {validationLabel}
      </span>
    </span>
  );
}

function ProductShape({ data }: NodeProps<Node<ShapeData>>) {
  const { t } = useTranslation();
  const owner =
    data.node.owners.find((item) => item.kind === 'user') ??
    data.node.owners[0];
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'relative rounded-2xl border bg-white px-4 py-3'
      )}
      {...shapeAttributes(data)}
    >
      {data.ports.length ? (
        data.ports.map((port, index) => (
          <Handle
            key={port.handleId}
            id={port.handleId}
            type="target"
            position={Position.Left}
            style={{ top: 113 + index * 54 }}
            className="nodrag nopan !pointer-events-auto !h-4 !w-4 cursor-pointer !border-[3px] !border-white !bg-primary shadow-sm"
            data-testid="lineage-port-handle"
            aria-label={t('dataProductDetails.lineage.graph.portDetails', {
              name: port.name,
            })}
            onClick={(event) => {
              event.stopPropagation();
              data.selectNode(port.node.id);
            }}
          />
        ))
      ) : (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-3 !w-3 !border-2 !border-white !bg-primary-400"
        />
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-white !bg-primary-400"
      />
      <div className="flex items-start gap-2 border-b border-hairline pb-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
          <ToolLogo node={data.node} />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-sm font-semibold text-ink"
            title={lineageNodeTitle(data.node)}
          >
            {lineageNodeTitle(data.node)}
          </p>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
            {owner ? (
              <>
                <Avatar
                  name={owner.name}
                  size="xs"
                  className="!h-4 !w-4 !text-[8px]"
                />
                <span className="truncate text-[10px] text-muted">
                  {owner.name}
                </span>
              </>
            ) : (
              <span className="truncate text-[10px] text-muted">
                {data.noOwner}
              </span>
            )}
          </div>
        </div>
        <StatusDot data={data} />
      </div>
      <p className="py-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
        {t('dataProductDetails.lineage.graph.details.ports')}
      </p>
      {data.ports.length ? (
        <div className="space-y-1">
          {data.ports.map((port) => (
            <button
              key={port.node.id}
              type="button"
              className="nodrag nopan flex h-[50px] w-full flex-col justify-center border-t border-hairline px-2 text-left first:border-t-0 hover:bg-primary-50/60"
              data-testid="lineage-port"
              data-port-name={port.name}
              onClick={(event) => {
                event.stopPropagation();
                data.selectNode(port.node.id);
              }}
            >
              <span className="truncate text-[11px] font-semibold text-ink">
                {port.name}
              </span>
              {port.contract ? (
                <ContractChip contract={port.contract} />
              ) : (
                <span className="truncate text-[9px] text-muted">
                  {platformLabel(port.node.platform)}
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-secondary-50 px-3 py-2 text-[10px] text-muted">
          {t('dataProductDetails.lineage.graph.emptyLane')}
        </p>
      )}
    </div>
  );
}

function ConsumerShape({ data }: NodeProps<Node<ShapeData>>) {
  const { t } = useTranslation();
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'flex items-center gap-2 rounded-xl border bg-white px-3'
      )}
      {...shapeAttributes(data)}
    >
      <ShapeHandles kind={data.kind} />
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
        <ToolLogo node={data.node} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className="block truncate text-xs font-semibold text-ink"
          title={lineageNodeTitle(data.node)}
        >
          {lineageNodeTitle(data.node)}
        </span>
        <span className="block truncate text-[10px] text-muted">
          {t(`dataProductDetails.lineage.graph.type.${data.node.type}`, {
            defaultValue: data.node.type,
          })}
        </span>
      </span>
      <StatusDot data={data} />
    </div>
  );
}

function GenericShape({ data }: NodeProps<Node<ShapeData>>) {
  const { t } = useTranslation();
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className={shapeClass(
        data,
        'flex items-center gap-2 rounded-xl border bg-white px-3'
      )}
      {...shapeAttributes(data)}
    >
      <ShapeHandles kind={data.kind} />
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
        <ToolLogo node={data.node} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink">
          {lineageNodeTitle(data.node)}
        </span>
        <span className="block truncate text-[10px] text-muted">
          {t(`dataProductDetails.lineage.graph.type.${data.node.type}`, {
            defaultValue: data.node.type,
          })}
        </span>
      </span>
      <StatusDot data={data} />
    </div>
  );
}

function LaneHeader({
  data,
}: NodeProps<Node<{ label: string; count: number; width: number }>>) {
  return (
    <div
      style={{ width: data.width }}
      className="flex items-center justify-between border-b border-hairline pb-2"
      data-testid="lineage-lane"
    >
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        {data.label}
      </span>
      <span className="rounded-full bg-secondary-100 px-2 text-[11px] font-medium text-secondary-700">
        {data.count}
      </span>
    </div>
  );
}

const NODE_TYPES = {
  source: SourceShape,
  pipeline: PipelineShape,
  storage: StorageShape,
  product: ProductShape,
  consumer: ConsumerShape,
  generic: GenericShape,
  lane: LaneHeader,
};

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </h4>
      {children}
    </section>
  );
}

function DetailsPanel({
  node,
  contractNode,
  onClose,
}: {
  node: LineageGraphNode;
  contractNode?: LineageGraphNode;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const none = t('dataProductDetails.lineage.graph.details.none');
  const contract = node.contract ?? contractNode?.contract;
  const transformInputs = (name: string) =>
    node.hop?.inputs.filter((input) => input.transform === name) ?? [];
  return (
    <aside
      className="absolute right-0 top-0 z-10 flex h-full w-80 flex-col border-l border-hairline bg-white shadow-lg"
      aria-label={lineageNodeTitle(node)}
      data-testid="lineage-details"
    >
      <div className="flex items-start gap-2 border-b border-hairline px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
          <ToolLogo node={node} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-ink">
            {lineageNodeTitle(node)}
          </p>
          <p className="text-xs text-muted" data-testid="lineage-details-kind">
            {node.subtype === 'logical'
              ? t('dataProductDetails.lineage.graph.port')
              : t(`dataProductDetails.lineage.graph.type.${node.type}`, {
                  defaultValue: node.type,
                })}{' '}
            · {platformLabel(node.platform)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-muted hover:bg-secondary-100"
          aria-label={t('dataProductDetails.lineage.graph.details.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-xs text-ink">
        <Status
          status={STATUS_PILL[node.status] ?? 'unknown'}
          label={t(`dataProductDetails.lineage.graph.status.${node.status}`, {
            defaultValue: node.status,
          })}
          display="dot"
        />
        {node.status === 'awaiting_first_run' && (
          <p className="text-muted" data-testid="lineage-awaiting-first-run">
            {t('dataProductDetails.lineage.graph.details.awaitingFirstRun')}
          </p>
        )}
        {node.description && <p className="text-muted">{node.description}</p>}
        <Row label={t('dataProductDetails.lineage.graph.details.owners')}>
          {node.owners.length ? (
            <ul className="space-y-1.5">
              {node.owners.map((owner) => (
                <li
                  key={`${owner.urn}-${owner.type}`}
                  className="flex items-center gap-2"
                >
                  <Avatar name={owner.name} size="xs" />
                  <span className="min-w-0 flex-1 truncate">{owner.name}</span>
                  {owner.type && (
                    <span className="text-[10px] text-muted">
                      {owner.type.replace(/_/g, ' ').toLowerCase()}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">
              {t('dataProductDetails.lineage.graph.details.noOwner')}
            </p>
          )}
        </Row>
        <Row label={t('dataProductDetails.lineage.graph.details.team')}>
          <p>{node.team?.name ?? none}</p>
        </Row>
        <Row label={t('dataProductDetails.lineage.graph.details.domain')}>
          <p>{node.domain?.name ?? none}</p>
        </Row>
        <Row label={t('dataProductDetails.lineage.graph.details.tags')}>
          {node.tags.length ? (
            <div className="flex flex-wrap gap-1">
              {node.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : (
            <p>{none}</p>
          )}
        </Row>
        {!!node.ports?.length && (
          <Row label={t('dataProductDetails.lineage.graph.details.ports')}>
            <ul className="space-y-1 font-mono text-[11px]">
              {node.ports.map((port) => (
                <li key={port.urn}>{port.name}</li>
              ))}
            </ul>
          </Row>
        )}
        {contract && (
          <>
            {contractNode && (
              <Row
                label={t('dataProductDetails.lineage.graph.details.contract')}
              >
                <p data-testid="lineage-contract-name">
                  {platformLabel(contractNode.platform)} · {contractNode.name}
                </p>
              </Row>
            )}
            <Row label={t('dataProductDetails.lineage.graph.details.version')}>
              <p>v{contract.version}</p>
            </Row>
            <Row
              label={t(
                'dataProductDetails.lineage.graph.details.contractStatus'
              )}
            >
              <p>
                {t(
                  `dataProductDetails.lineage.graph.contractStatus.${contract.status}`,
                  { defaultValue: contract.status }
                )}
              </p>
            </Row>
            <Row
              label={t(
                'dataProductDetails.lineage.graph.details.lastValidation'
              )}
            >
              {contract.last_validation ? (
                <p>
                  {t(
                    `dataProductDetails.lineage.graph.validation.${contract.last_validation.result}`,
                    { defaultValue: contract.last_validation.result }
                  )}{' '}
                  ·{' '}
                  {formatDateTime(contract.last_validation.time, i18n.language)}
                </p>
              ) : (
                <p>{none}</p>
              )}
            </Row>
          </>
        )}
        {!!node.hop?.transforms.length && (
          <Row
            label={t('dataProductDetails.lineage.graph.details.transforms', {
              count: node.hop.transform_count,
            })}
          >
            <ol className="space-y-1.5">
              {node.hop.transforms.map((transform, index) => {
                const inputs = transformInputs(transform.name);
                return (
                  <li
                    key={`${transform.name}-${index}`}
                    className="rounded-md border border-hairline px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-secondary-100 text-[9px] font-semibold text-secondary-700">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {transform.name}
                      </span>
                      <span className="shrink-0 rounded bg-secondary-100 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                        {transform.type}
                      </span>
                    </div>
                    {inputs.map((input, inputIndex) => (
                      <p
                        key={`${input.kind}-${input.reference}-${inputIndex}`}
                        className="mt-1 pl-6 text-[10px] text-muted"
                      >
                        {t('dataProductDetails.lineage.graph.details.reads')}:{' '}
                        {input.reference || input.kind}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ol>
          </Row>
        )}
        <Row label={t('dataProductDetails.lineage.graph.details.lastChanged')}>
          <p>
            {node.last_changed
              ? formatDateTime(node.last_changed, i18n.language)
              : none}
          </p>
        </Row>
        <Row label={t('dataProductDetails.lineage.graph.details.links')}>
          {node.portal_url ? (
            <Link
              href={node.portal_url}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              {t('dataProductDetails.lineage.graph.details.open')}
            </Link>
          ) : contractNode?.portal_url ? (
            <Link
              href={contractNode.portal_url}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              {t('dataProductDetails.lineage.graph.details.openContract')}
            </Link>
          ) : (
            <p>{none}</p>
          )}
          {node.urn && (
            <p className="mt-1.5 break-all font-mono text-[10px] text-muted">
              {node.urn}
            </p>
          )}
        </Row>
      </div>
    </aside>
  );
}

function GraphCanvas({ graph }: { graph: LineageGraph }) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const presentation = useMemo(
    () => presentLineage(graph.nodes, graph.edges),
    [graph.edges, graph.nodes]
  );
  const layout = useMemo(
    () => layoutLineage(graph, LAYOUT, presentation),
    [graph, presentation]
  );

  const shapeByDetailId = useMemo(() => {
    const result = new Map(
      presentation.nodes.map((node) => [node.id, node.id])
    );
    for (const [productId, ports] of presentation.portsByProduct) {
      for (const port of ports) {
        result.set(port.node.id, productId);
        if (port.contract) result.set(port.contract.id, productId);
      }
    }
    for (const [hopId, pipeline] of presentation.pipelineByNode) {
      if (pipeline.flow) result.set(pipeline.flow.id, hopId);
      for (const task of pipeline.tasks) result.set(task.id, hopId);
    }
    return result;
  }, [presentation]);

  const selectedShapeId = selectedId ? shapeByDetailId.get(selectedId) : null;
  const focusedId = hoveredId ?? selectedShapeId;
  const related = useMemo(
    () => (focusedId ? relatedIds(presentation.edges, focusedId) : null),
    [focusedId, presentation.edges]
  );

  const baseNodes: Node[] = useMemo(() => {
    const statusLabel = (node: LineageGraphNode) =>
      t(`dataProductDetails.lineage.graph.status.${node.status}`, {
        defaultValue: node.status,
      });
    const lanes: Node[] = layout.lanes.map((lane) => ({
      id: `lane:${lane.lane}`,
      type: 'lane',
      position: { x: lane.x, y: 0 },
      data: {
        label: t(`dataProductDetails.lineage.graph.lanes.${lane.lane}`),
        count: lane.count,
        width: lane.width,
      },
      selectable: false,
      draggable: false,
    }));
    const shapes: Node[] = presentation.nodes.map((node) => {
      const kind = lineageNodeKind(node);
      const size = layout.sizes[node.id];
      return {
        id: node.id,
        type: NODE_KINDS[kind].component,
        position: layout.positions[node.id],
        style: size,
        draggable: true,
        data: {
          node,
          kind,
          ...size,
          selected: node.id === selectedShapeId,
          dimmed: related ? !related.has(node.id) : false,
          statusLabel: statusLabel(node),
          noOwner: t('dataProductDetails.lineage.graph.details.noOwner'),
          ports: presentation.portsByProduct.get(node.id) ?? [],
          pipeline: presentation.pipelineByNode.get(node.id),
          selectNode: (id: string) =>
            setSelectedId((current) => (current === id ? null : id)),
        } satisfies ShapeData,
      };
    });
    return [...lanes, ...shapes];
  }, [layout, presentation, related, selectedShapeId, t]);

  const [nodes, setNodes, onNodesChange] = useNodesState(baseNodes);
  useEffect(() => {
    setNodes((current) => keepCanvasState(current, baseNodes));
  }, [baseNodes, setNodes]);

  const edges: Edge[] = useMemo(
    () =>
      presentation.edges.map((edge) => {
        const active = related
          ? related.has(edge.from) && related.has(edge.to)
          : true;
        return {
          id: presentationEdgeId(edge),
          source: edge.from,
          target: edge.to,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: 'smoothstep',
          style: {
            stroke: 'rgb(var(--color-primary))',
            strokeOpacity: active ? (related ? 0.9 : 0.45) : 0.1,
            strokeWidth: related && active ? 2 : 1.5,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: active
              ? 'rgb(var(--color-primary))'
              : 'rgb(var(--color-secondary-300))',
          },
        };
      }),
    [presentation.edges, related]
  );

  const selected = graph.nodes.find((node) => node.id === selectedId) ?? null;
  const selectedPort = Array.from(presentation.portsByProduct.values())
    .flat()
    .find((port) => port.node.id === selectedId);

  return (
    <div className="relative h-[68vh] min-h-[560px] w-full bg-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onNodeClick={(_, node) =>
          node.type !== 'lane' &&
          setSelectedId((current) => (current === node.id ? null : node.id))
        }
        onNodeMouseEnter={(_, node) =>
          node.type !== 'lane' && setHoveredId(node.id)
        }
        onNodeMouseLeave={(_, node) =>
          setHoveredId((current) => (current === node.id ? null : current))
        }
        onPaneClick={() => setSelectedId(null)}
        nodesConnectable={false}
        nodesDraggable
        panOnDrag
        zoomOnScroll
        zoomOnPinch
        fitView
        fitViewOptions={{ padding: 0.06, minZoom: 0.7, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
      {selected && (
        <DetailsPanel
          node={selected}
          contractNode={selectedPort?.contract}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}

export default function LineageGraphView({ graph }: { graph: LineageGraph }) {
  const { t } = useTranslation();
  const { charts, dashboards, products } = graph.impact;
  return (
    <div
      className="overflow-hidden rounded-xl border border-hairline bg-white"
      data-testid="lineage-graph"
    >
      <div className="border-b border-hairline px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">
          {t('dataProductDetails.lineage.title')}
        </h3>
        <p className="mt-0.5 text-xs text-muted">
          {t('dataProductDetails.lineage.graph.subtitle')}
        </p>
        <p
          className="mt-2 text-sm font-medium text-ink"
          data-testid="lineage-impact"
        >
          {charts || dashboards
            ? lineageImpactLabel(t, charts, dashboards)
            : t('dataProductDetails.lineage.graph.noConsumers')}
          {products > 0 && (
            <span className="text-muted">
              {' · '}
              {t('dataProductDetails.lineage.graph.impactProducts', {
                count: products,
              })}
            </span>
          )}
        </p>
        {graph.source === 'fixed_stages' && (
          <p className="mt-2 rounded-lg bg-secondary-100 px-3 py-2 text-xs text-secondary-700">
            {t(
              `dataProductDetails.lineage.graph.fallback.${fallbackMessage(graph.fallback_reason)}`
            )}
          </p>
        )}
      </div>
      <ReactFlowProvider>
        <GraphCanvas graph={graph} />
      </ReactFlowProvider>
    </div>
  );
}
