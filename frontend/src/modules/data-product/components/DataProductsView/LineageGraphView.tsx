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
import {
  ArrowUpRight,
  BarChart3,
  Database,
  FileCode2,
  FileCheck2,
  Globe,
  LayoutDashboard,
  Package,
  Workflow,
  Cog,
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
  fallbackMessage,
  dataPathEdges,
  groupPipelineNodes,
  keepCanvasState,
  layoutLineage,
  lineagePlatformLabel,
  relatedIds,
} from '@/modules/data-product/utils/lineage-layout';

const CARD_WIDTH = 224;
const CARD_HEIGHT = 104;
const LANE_GAP = 56;
const ROW_GAP = 24;
const HEADER_HEIGHT = 56;
const PIPELINE_HEADER_HEIGHT = 68;
const PIPELINE_INSET = 12;
const PIPELINE_TASK_GAP = 12;
const PIPELINE_TASK_WIDTH = CARD_WIDTH - PIPELINE_INSET * 2;
const CONTRACT_CARD_HEIGHT = 132;

const SUPERSET_PATH =
  'M6.168 6.045C2.603 6.045 0 8.579 0 12.014c0 3.434 2.603 5.941 6.168 5.941 2.184 0 3.888-1.026 5.775-3.078 1.53 2.033 4.037 3.136 5.89 3.078 3.566 0 6.167-2.503 6.167-5.941 0-3.438-2.601-5.97-6.168-5.97-2.864 0-5.138 2.425-5.771 3.173-.76-.9-1.674-1.665-2.682-2.274-1.019-.588-2.084-.898-3.211-.898Zm2.875 1.303c1.156.595 1.952 1.42 2.639 2.304-.534.63-1.245 1.483-1.739 2.07-.56-.658-1.58-1.907-2.609-2.308ZM6.186 9.703c1.018.027 1.81.458 3.435 2.408-1.158 1.378-2.202 2.244-3.435 2.244-1.51 0-2.41-.99-2.41-2.31s.906-2.382 2.41-2.342zm11.535 0c1.51 0 2.408 1.026 2.408 2.342 0 1.315-.862 2.301-2.402 2.31-.571-.037-1.529-.026-3.442-2.314l.074-.09.002.002c1.122-1.328 2.097-2.25 3.36-2.25zm-3.762 2.738c.61.68 1.795 1.988 2.713 2.24l-1.684 2.016h-.002c-.753-.371-2.031-1.134-2.716-2.215l1.689-2.04z';

const PLATFORM_IMAGES: Record<string, string> = {
  airflow: '/apache-airflow.png',
  s3: '/minio-light.png',
  minio: '/minio-light.png',
  clickhouse: '/clickhouse.png',
  postgres: '/postgre.png',
};

const platformLabel = (platform: string) =>
  lineagePlatformLabel(platform, branding.appName);

function iconOf(node: LineageGraphNode): LucideIcon {
  if (node.subtype === 'hop') return FileCode2;
  switch (node.type) {
    case 'source':
      return Globe;
    case 'dataFlow':
      return Workflow;
    case 'dataJob':
      return Cog;
    case 'dataProduct':
      return Package;
    case 'dataContract':
      return FileCheck2;
    case 'chart':
      return BarChart3;
    case 'dashboard':
      return LayoutDashboard;
    default:
      return Database;
  }
}

function ToolLogo({ node }: { node: LineageGraphNode }) {
  const { t } = useTranslation();
  const label =
    node.type === 'dataContract'
      ? t('dataProductDetails.lineage.graph.tools.dataHubContract')
      : node.platform === 'hop'
        ? t('dataProductDetails.lineage.graph.tools.apacheHop')
        : platformLabel(node.platform);
  const image = PLATFORM_IMAGES[node.platform];
  if (image) {
    return (
      <Image
        src={image}
        alt={label}
        width={18}
        height={18}
        className="object-contain"
        unoptimized
      />
    );
  }
  if (node.platform === 'superset') {
    return (
      <svg
        className="h-[18px] w-[18px] text-primary"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-label={label}
      >
        <path d={SUPERSET_PATH} />
      </svg>
    );
  }
  if (node.platform === 'hop') {
    return <FileCode2 className="h-[18px] w-[18px]" aria-label={label} />;
  }
  if (node.platform === 'datahub') {
    return <FileCheck2 className="h-[18px] w-[18px]" aria-label={label} />;
  }
  const Icon = iconOf(node);
  return <Icon className="h-4 w-4" aria-hidden />;
}

const STATUS_DOT: Record<string, string> = {
  ok: 'bg-success-muted',
  removed: 'bg-danger',
  not_catalogued: 'bg-secondary-300',
  unknown: 'bg-secondary-300',
};

// The keys the shared Status pill knows, per graph status.
const STATUS_PILL: Record<string, string> = {
  ok: 'success',
  removed: 'error',
  not_catalogued: 'unknown',
  unknown: 'unknown',
};

type CardData = {
  node: LineageGraphNode;
  width: number;
  height: number;
  dimmed: boolean;
  selected: boolean;
  typeLabel: string;
  statusLabel: string;
  noOwner: string;
  contractStatusLabel?: string;
  validationLabel?: string;
};

function LineageCard({ data }: NodeProps<Node<CardData>>) {
  const {
    node,
    width,
    height,
    dimmed,
    selected,
    typeLabel,
    statusLabel,
    noOwner,
    contractStatusLabel,
    validationLabel,
  } = data;
  const owner = node.owners.find((o) => o.kind === 'user') ?? node.owners[0];
  return (
    <div
      style={{ width, height }}
      className={`flex cursor-pointer flex-col gap-2 rounded-xl border bg-white px-3 py-2.5 text-left shadow-sm transition-opacity ${
        selected
          ? 'border-primary ring-2 ring-primary-100'
          : 'border-hairline hover:border-primary-300'
      } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
      data-testid="lineage-card"
      data-lane={node.lane}
      data-type={node.type}
      data-subtype={node.subtype ?? undefined}
      data-node-id={node.id}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-secondary-300"
      />
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
          <ToolLogo node={node} />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-[13px] font-semibold text-ink"
            title={node.name}
          >
            {node.name}
          </p>
          <p className="truncate text-[11px] text-muted">{typeLabel}</p>
        </div>
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[node.status] ?? STATUS_DOT.not_catalogued}`}
          title={statusLabel}
          aria-label={statusLabel}
        />
      </div>
      {node.contract ? (
        <div className="mt-auto space-y-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-secondary-100 px-2 py-0.5 font-medium text-secondary-700">
              {contractStatusLabel}
            </span>
            <span className="font-mono text-muted">
              v{node.contract.version}
            </span>
          </div>
          {validationLabel && (
            <p
              className="truncate border-t border-hairline pt-1.5 text-muted"
              data-testid="lineage-contract-validation"
              title={validationLabel}
            >
              {validationLabel}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-auto flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {owner ? (
              <>
                <Avatar
                  name={owner.name}
                  size="xs"
                  className="!h-5 !w-5 !text-[9px]"
                />
                <span className="truncate text-[11px] text-ink">
                  {owner.name}
                  {node.team && node.team.name !== owner.name && (
                    <span className="text-muted"> · {node.team.name}</span>
                  )}
                </span>
              </>
            ) : (
              <span className="truncate text-[11px] text-muted">{noOwner}</span>
            )}
          </div>
          <span className="shrink-0 rounded-full border border-hairline px-2 py-0.5 text-[10px] font-medium text-secondary-700">
            {platformLabel(node.platform)}
          </span>
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-secondary-300"
      />
    </div>
  );
}

type PipelineData = {
  node: LineageGraphNode;
  height: number;
  taskLabel: string;
  dimmed: boolean;
  selected: boolean;
  statusLabel: string;
};

function PipelineGroup({ data }: NodeProps<Node<PipelineData>>) {
  const { node, height, taskLabel, dimmed, selected, statusLabel } = data;
  return (
    <div
      style={{ width: CARD_WIDTH, height }}
      className={`rounded-xl border bg-secondary-50/80 shadow-sm transition-opacity ${
        selected ? 'border-primary ring-2 ring-primary-100' : 'border-hairline'
      } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
      data-testid="lineage-card"
      data-lane={node.lane}
      data-type={node.type}
      data-subtype={node.subtype ?? undefined}
      data-node-id={node.id}
    >
      <div className="flex h-[56px] items-center gap-2 border-b border-hairline px-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-sm">
          <ToolLogo node={node} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-ink">
            {node.name}
          </p>
          <p className="truncate text-[11px] text-muted">{taskLabel}</p>
        </div>
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[node.status] ?? STATUS_DOT.not_catalogued}`}
          title={statusLabel}
          aria-label={statusLabel}
        />
      </div>
    </div>
  );
}

function LaneHeader({
  data,
}: NodeProps<Node<{ label: string; count: number }>>) {
  return (
    <div
      style={{ width: CARD_WIDTH }}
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
  card: LineageCard,
  pipeline: PipelineGroup,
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
  onClose,
}: {
  node: LineageGraphNode;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const none = t('dataProductDetails.lineage.graph.details.none');
  const transformInputs = (name: string) =>
    node.hop?.inputs.filter((input) => input.transform === name) ?? [];
  return (
    <aside
      className="absolute right-0 top-0 z-10 flex h-full w-80 flex-col border-l border-hairline bg-white shadow-lg"
      aria-label={node.name}
      data-testid="lineage-details"
    >
      <div className="flex items-start gap-2 border-b border-hairline px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
          <ToolLogo node={node} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-ink">
            {node.name}
          </p>
          <p className="text-xs text-muted">
            {t(`dataProductDetails.lineage.graph.type.${node.type}`, {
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
        {node.contract && (
          <>
            <Row label={t('dataProductDetails.lineage.graph.details.version')}>
              <p>v{node.contract.version}</p>
            </Row>
            <Row
              label={t(
                'dataProductDetails.lineage.graph.details.contractStatus'
              )}
            >
              <p>
                {t(
                  `dataProductDetails.lineage.graph.contractStatus.${node.contract.status}`,
                  { defaultValue: node.contract.status }
                )}
              </p>
            </Row>
            <Row
              label={t(
                'dataProductDetails.lineage.graph.details.lastValidation'
              )}
            >
              {node.contract.last_validation ? (
                <p>
                  {t(
                    `dataProductDetails.lineage.graph.validation.${node.contract.last_validation.result}`,
                    { defaultValue: node.contract.last_validation.result }
                  )}{' '}
                  ·{' '}
                  {formatDateTime(
                    node.contract.last_validation.time,
                    i18n.language
                  )}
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

const pipelineHeight = (taskCount: number) =>
  Math.max(
    CARD_HEIGHT,
    PIPELINE_HEADER_HEIGHT +
      taskCount * CARD_HEIGHT +
      Math.max(0, taskCount - 1) * PIPELINE_TASK_GAP +
      PIPELINE_INSET
  );

const isPipelineGroup = (node: LineageGraphNode) =>
  node.type === 'dataFlow' ||
  (node.type === 'stage' && node.subtype === 'airflow');

function GraphCanvas({ graph }: { graph: LineageGraph }) {
  const { t, i18n } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const visibleEdges = useMemo(
    () => dataPathEdges(graph.nodes, graph.edges),
    [graph.edges, graph.nodes]
  );
  const grouping = useMemo(
    () => groupPipelineNodes(graph.nodes),
    [graph.nodes]
  );

  const layout = useMemo(
    () =>
      layoutLineage(
        { nodes: graph.nodes, edges: visibleEdges },
        {
          cardWidth: CARD_WIDTH,
          cardHeight: CARD_HEIGHT,
          laneGap: LANE_GAP,
          rowGap: ROW_GAP,
          headerHeight: HEADER_HEIGHT,
          heightOf: (node) => {
            if (isPipelineGroup(node)) {
              return pipelineHeight(
                grouping.tasksByFlow.get(node.id)?.length ?? 0
              );
            }
            return node.contract ? CONTRACT_CARD_HEIGHT : CARD_HEIGHT;
          },
        }
      ),
    [graph.nodes, grouping.tasksByFlow, visibleEdges]
  );

  const focusedId = hoveredId ?? selectedId;
  const related = useMemo(() => {
    if (!focusedId) return null;
    const ids = relatedIds(visibleEdges, focusedId);
    const focused = graph.nodes.find((node) => node.id === focusedId);
    if (focused?.flow_id) ids.add(focused.flow_id);
    for (const task of grouping.tasksByFlow.get(focusedId) ?? []) {
      for (const id of relatedIds(visibleEdges, task.id)) ids.add(id);
    }
    return ids;
  }, [focusedId, graph.nodes, grouping.tasksByFlow, visibleEdges]);

  const baseNodes: Node[] = useMemo(() => {
    const statusLabel = (node: LineageGraphNode) =>
      t(`dataProductDetails.lineage.graph.status.${node.status}`, {
        defaultValue: node.status,
      });
    const cardData = (
      node: LineageGraphNode,
      width = CARD_WIDTH,
      height = node.contract ? CONTRACT_CARD_HEIGHT : CARD_HEIGHT
    ): CardData => {
      const validation = node.contract?.last_validation;
      const validationResult = validation
        ? t(
            `dataProductDetails.lineage.graph.validation.${validation.result}`,
            { defaultValue: validation.result }
          )
        : '';
      return {
        node,
        width,
        height,
        selected: node.id === selectedId,
        dimmed: related ? !related.has(node.id) : false,
        typeLabel:
          node.subtype === 'hop'
            ? node.hop?.transform_count
              ? `${t('dataProductDetails.lineage.graph.hop')} · ${t(
                  'dataProductDetails.lineage.graph.transformCount',
                  { count: node.hop.transform_count }
                )}`
              : t('dataProductDetails.lineage.graph.hop')
            : node.subtype === 'logical'
              ? `${t('dataProductDetails.lineage.graph.port')} · ${node.port ?? ''}`
              : t(`dataProductDetails.lineage.graph.type.${node.type}`, {
                  defaultValue: node.type,
                }),
        statusLabel: statusLabel(node),
        noOwner: t('dataProductDetails.lineage.graph.details.noOwner'),
        contractStatusLabel: node.contract
          ? t(
              `dataProductDetails.lineage.graph.contractStatus.${node.contract.status}`,
              { defaultValue: node.contract.status }
            )
          : undefined,
        validationLabel: validation
          ? t('dataProductDetails.lineage.graph.validationSummary', {
              result: validationResult,
              time: formatDateTime(validation.time, i18n.language),
            })
          : undefined,
      };
    };

    const lanes: Node[] = layout.lanes.map((lane) => ({
      id: `lane:${lane.lane}`,
      type: 'lane',
      position: { x: lane.x, y: 0 },
      data: {
        label: t(`dataProductDetails.lineage.graph.lanes.${lane.lane}`),
        count: lane.count,
      },
      selectable: false,
      draggable: false,
    }));
    const groups: Node[] = grouping.topLevelNodes
      .filter((node) => isPipelineGroup(node) && layout.positions[node.id])
      .map((node) => {
        const taskCount = grouping.tasksByFlow.get(node.id)?.length ?? 0;
        const height = pipelineHeight(taskCount);
        return {
          id: node.id,
          type: 'pipeline',
          position: layout.positions[node.id],
          style: { width: CARD_WIDTH, height },
          draggable: true,
          data: {
            node,
            height,
            selected: node.id === selectedId,
            dimmed: related ? !related.has(node.id) : false,
            taskLabel: t('dataProductDetails.lineage.graph.pipelineTasks', {
              count: taskCount,
            }),
            statusLabel: statusLabel(node),
          },
        };
      });
    const cards: Node[] = grouping.topLevelNodes
      .filter((node) => !isPipelineGroup(node) && layout.positions[node.id])
      .map((node) => ({
        id: node.id,
        type: 'card',
        position: layout.positions[node.id],
        draggable: true,
        data: cardData(node),
      }));
    const tasks: Node[] = Array.from(grouping.tasksByFlow.entries()).flatMap(
      ([flowId, taskNodes]) =>
        taskNodes.map((node, index) => ({
          id: node.id,
          type: 'card',
          parentId: flowId,
          extent: 'parent' as const,
          position: {
            x: PIPELINE_INSET,
            y:
              PIPELINE_HEADER_HEIGHT +
              index * (CARD_HEIGHT + PIPELINE_TASK_GAP),
          },
          draggable: true,
          data: cardData(node, PIPELINE_TASK_WIDTH, CARD_HEIGHT),
        }))
    );
    return [...lanes, ...groups, ...cards, ...tasks];
  }, [grouping, i18n.language, layout, related, selectedId, t]);

  const [nodes, setNodes, onNodesChange] = useNodesState(baseNodes);
  useEffect(() => {
    setNodes((current) => keepCanvasState(current, baseNodes));
  }, [baseNodes, setNodes]);

  const edges: Edge[] = useMemo(
    () =>
      visibleEdges.map((edge) => {
        const active = related
          ? related.has(edge.from) && related.has(edge.to)
          : true;
        return {
          id: `${edge.from}->${edge.to}`,
          source: edge.from,
          target: edge.to,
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
    [related, visibleEdges]
  );

  const selected = graph.nodes.find((node) => node.id === selectedId) ?? null;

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
        fitViewOptions={{ padding: 0.06, minZoom: 0.75, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
      {selected && (
        <DetailsPanel node={selected} onClose={() => setSelectedId(null)} />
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
            ? t('dataProductDetails.lineage.graph.impact', {
                charts,
                dashboards,
              })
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
