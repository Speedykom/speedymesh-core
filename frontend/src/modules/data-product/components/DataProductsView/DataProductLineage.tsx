import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { X, RefreshCw, ArrowUpRight } from 'lucide-react';
import {
  useGetDataProductLineageQuery,
  useGetDataProductLineageByNameQuery,
} from '@/modules/data-product/data-product';
import type {
  LineageNode,
  LineageStage,
  DataProductLineageResponse,
} from '@/modules/data-product/interface';
import { isHopInputStage } from '@/modules/data-product/interface';
import Button from '@/common/components/ui/Button';
import LineageGraphView from './LineageGraphView';

const SUPERSET_PATH =
  'M6.168 6.045C2.603 6.045 0 8.579 0 12.014c0 3.434 2.603 5.941 6.168 5.941 2.184 0 3.888-1.026 5.775-3.078 1.53 2.033 4.037 3.136 5.89 3.078 3.566 0 6.167-2.503 6.167-5.941 0-3.438-2.601-5.97-6.168-5.97-2.864 0-5.138 2.425-5.771 3.173-.76-.9-1.674-1.665-2.682-2.274-1.019-.588-2.084-.898-3.211-.898Zm2.875 1.303c1.156.595 1.952 1.42 2.639 2.304-.534.63-1.245 1.483-1.739 2.07-.56-.658-1.58-1.907-2.609-2.308ZM6.186 9.703c1.018.027 1.81.458 3.435 2.408-1.158 1.378-2.202 2.244-3.435 2.244-1.51 0-2.41-.99-2.41-2.31s.906-2.382 2.41-2.342zm11.535 0c1.51 0 2.408 1.026 2.408 2.342 0 1.315-.862 2.301-2.402 2.31-.571-.037-1.529-.026-3.442-2.314l.074-.09.002.002c1.122-1.328 2.097-2.25 3.36-2.25zm-3.762 2.738c.61.68 1.795 1.988 2.713 2.24l-1.684 2.016h-.002c-.753-.371-2.031-1.134-2.716-2.215l1.689-2.04z';

type StageMeta = { accent: string; img: string | null };

const STAGE_META: Record<string, StageMeta> = {
  airflow: { accent: '#017CEE', img: '/apache-airflow.png' },
  hop: { accent: '#F26D21', img: null },
  minio: { accent: '#C72E49', img: '/minio-light.png' },
  clickhouse: { accent: '#F5A623', img: '/clickhouse.png' },
  backend_db: { accent: '#336791', img: '/postgre.png' },
  superset: { accent: '#20A7C9', img: null },
};

const FALLBACK_META: StageMeta = { accent: '#64748b', img: null };
const INPUT_META: StageMeta = { accent: '#94A3B8', img: null };

const stageMeta = (stage: string): StageMeta =>
  isHopInputStage(stage) ? INPUT_META : (STAGE_META[stage] ?? FALLBACK_META);

const HOP_INPUT_INDEX_PATTERN = /^hop_input_(\d+)$/;

// `hop_input_${index}` stages are dynamic (one per Hop pipeline input, an
// unbounded count), so there is no finite set of `hop_input_N` translation
// keys to add. Instead this falls back to a single generic
// `dataProductDetails.lineage.stage.hop_input` label with the (1-based)
// input number appended, mirroring how `humanize` builds a label for any
// other unknown stage.
const stageLabel = (
  stage: LineageStage,
  t: (key: string) => string
): string => {
  const hopInputMatch = stage.match(HOP_INPUT_INDEX_PATTERN);
  if (hopInputMatch) {
    const label =
      t('dataProductDetails.lineage.stage.hop_input') || 'Hop Input';
    return `${label} ${Number(hopInputMatch[1]) + 1}`;
  }
  return t(`dataProductDetails.lineage.stage.${stage}`) || humanize(stage);
};

const NODE_WIDTH = 256;
const NODE_GAP = 104;
const INPUT_ROW_GAP = 132;

const humanize = (value: string): string =>
  (value || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

function PlatformLogo({
  stage,
  size = 26,
}: {
  stage: LineageStage;
  size?: number;
}) {
  const { t } = useTranslation();
  const meta = stageMeta(stage);
  if (meta.img) {
    return (
      <Image
        src={meta.img}
        alt={`${stage} logo`}
        width={size}
        height={size}
        className="object-contain"
        unoptimized
      />
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={meta.accent}
      aria-label={t('shared.supersetLogo')}
    >
      <path d={SUPERSET_PATH} />
    </svg>
  );
}

type NodeStatus = 'resolved' | 'auth_error' | 'unavailable' | 'absent';

const nodeStatus = (node: LineageNode): NodeStatus => {
  if (node.exists_in_datahub) return 'resolved';
  if (node.error === 'datahub_auth_error') return 'auth_error';
  if (node.error === 'datahub_unavailable' || node.error === 'fetch_failed')
    return 'unavailable';
  return 'absent';
};

function useStatusMeta(status: NodeStatus) {
  const { t } = useTranslation();
  const map: Record<NodeStatus, { label: string; dot: string; text: string }> =
    {
      resolved: {
        label: t('dataProductDetails.lineage.statusResolved') || 'In DataHub',
        dot: 'bg-emerald-500',
        text: 'text-emerald-600',
      },
      auth_error: {
        label: t('dataProductDetails.lineage.statusAuthError') || 'Auth error',
        dot: 'bg-rose-500',
        text: 'text-rose-600',
      },
      unavailable: {
        label:
          t('dataProductDetails.lineage.statusUnavailable') || 'Unavailable',
        dot: 'bg-rose-500',
        text: 'text-rose-600',
      },
      absent: {
        label: t('dataProductDetails.lineage.statusAbsent') || 'Not ingested',
        dot: 'bg-gray-300',
        text: 'text-gray-400',
      },
    };
  return map[status];
}

type StageNodeData = {
  node: LineageNode;
  isActive: boolean;
  onOpen: (stage: LineageStage) => void;
};

function StageNode({ data, selected }: NodeProps) {
  const { t } = useTranslation();
  const { node, isActive, onOpen } = data as unknown as StageNodeData;
  const meta = stageMeta(node.stage);
  const status = nodeStatus(node);
  const statusMeta = useStatusMeta(status);
  const active = selected || isActive;

  const tech = node.technical;
  const metaBits: string[] = [];
  if (tech?.entity_type === 'dataset') {
    if (Array.isArray(tech.schema))
      metaBits.push(
        `${tech.schema.length} ${t('dataProductDetails.lineage.fields') || 'fields'}`
      );
    if (tech.custom_properties?.engine)
      metaBits.push(String(tech.custom_properties.engine));
  } else if (tech?.entity_type === 'dataFlow' && Array.isArray(tech.jobs)) {
    metaBits.push(
      `${tech.jobs.length} ${t('dataProductDetails.lineage.tasks') || 'tasks'}`
    );
  }
  if (node.hop && node.hop.transform_count > 0) {
    metaBits.push(
      `${node.hop.transform_count} ${
        t('dataProductDetails.lineage.transforms') || 'transforms'
      }`
    );
  }
  if (isHopInputStage(node.stage) && typeof node.context?.kind === 'string') {
    metaBits.push(humanize(node.context.kind));
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(node.stage)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen(node.stage);
      }}
      className={`relative flex w-64 overflow-hidden rounded-lg bg-white outline-none transition-shadow ${
        active
          ? 'shadow-[0_8px_24px_-6px_rgba(16,24,40,0.18)] ring-1'
          : 'shadow-[0_1px_2px_rgba(16,24,40,0.06)] ring-1 ring-gray-200 hover:shadow-[0_4px_12px_-4px_rgba(16,24,40,0.14)]'
      }`}
      style={
        active
          ? ({ ['--tw-ring-color' as any]: meta.accent } as React.CSSProperties)
          : undefined
      }
    >
      {/* brand rail */}
      <span
        className="w-1 shrink-0"
        style={{ backgroundColor: meta.accent }}
        aria-hidden
      />
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-2 !border-white"
        style={{ background: meta.accent }}
      />

      <div className="min-w-0 flex-1 p-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-100 bg-white">
            <PlatformLogo stage={node.stage} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-gray-900">
              {stageLabel(node.stage, t)}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-gray-400">
              {humanize(node.layer)}
            </p>
          </div>
        </div>

        <p
          className="mt-2.5 truncate text-[11px] text-gray-500"
          title={node.title}
        >
          {node.title}
        </p>

        <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-2">
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            <span className={`text-[10px] font-medium ${statusMeta.text}`}>
              {statusMeta.label}
            </span>
          </span>
          {metaBits.length > 0 && (
            <span className="truncate text-[10px] text-gray-400">
              {metaBits.join(' · ')}
            </span>
          )}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-2 !border-white"
        style={{ background: meta.accent }}
      />
    </div>
  );
}

const nodeTypes = { stageNode: StageNode };

function KeyValueRows({ obj }: { obj: Record<string, unknown> }) {
  const entries = Object.entries(obj || {}).filter(
    ([, v]) => v !== null && v !== undefined && v !== ''
  );
  if (entries.length === 0) return null;
  return (
    <dl className="divide-y divide-gray-100 rounded-md border border-gray-100">
      {entries.map(([k, v]) => (
        <div key={k} className="flex gap-2 px-2.5 py-1.5">
          <dt className="w-2/5 shrink-0 text-[11px] font-medium text-gray-500">
            {humanize(k)}
          </dt>
          <dd className="w-3/5 break-words text-[11px] text-gray-700">
            {typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function NodeDetail({
  node,
  onClose,
}: {
  node: LineageNode;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const tech = node.technical;
  const status = nodeStatus(node);
  const statusMeta = useStatusMeta(status);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-100 bg-white">
            <PlatformLogo stage={node.stage} size={22} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900">
              {stageLabel(node.stage, t)}
            </p>
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              <span className={`text-[10px] font-medium ${statusMeta.text}`}>
                {statusMeta.label}
              </span>
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={X}
          onClick={onClose}
          aria-label={t('buttons.close') || 'Close'}
        />
      </div>

      <div className="nowheel min-h-0 flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3.5">
        <div>
          <p className="text-xs font-medium text-gray-700">{node.title}</p>
          {node.urn && (
            <p className="mt-1.5 break-all rounded bg-gray-50 px-2 py-1 font-mono text-[10px] leading-relaxed text-gray-500">
              {node.urn}
            </p>
          )}
        </div>

        {node.context && Object.keys(node.context).length > 0 && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.contextTitle') || 'Context'}
            </h4>
            <KeyValueRows obj={node.context as Record<string, unknown>} />
          </section>
        )}

        {tech?.schema && tech.schema.length > 0 && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.schemaTitle') || 'Schema'} (
              {tech.schema.length})
            </h4>
            <div className="overflow-hidden rounded-md border border-gray-100">
              <table className="w-full text-[11px]">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-medium">
                      {t('dataProductDetails.lineage.colName') || 'Column'}
                    </th>
                    <th className="px-2.5 py-1.5 text-left font-medium">
                      {t('dataProductDetails.lineage.colType') || 'Type'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tech.schema.map((f, i) => (
                    <tr key={`${f.name}-${i}`}>
                      <td className="px-2.5 py-1.5 font-medium text-gray-700">
                        {f.name}
                        {f.nullable === false && (
                          <span className="ml-1 text-[9px] text-rose-500">
                            *
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono text-gray-500">
                        {f.native_type || f.type || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tech?.jobs && tech.jobs.length > 0 && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.tasksTitle') || 'Pipeline tasks'} (
              {tech.jobs.length})
            </h4>
            <ol className="space-y-1">
              {tech.jobs.map((job, i) => (
                <li
                  key={job.urn}
                  className="flex items-center gap-2 rounded-md border border-gray-100 px-2.5 py-1.5"
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[9px] font-semibold text-gray-500">
                    {i + 1}
                  </span>
                  <span className="truncate text-[11px] text-gray-700">
                    {job.job_id || job.name || job.urn}
                  </span>
                  {job.external_url && (
                    <a
                      href={job.external_url}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto text-gray-400 hover:text-primary"
                      title={t('dataProductDetails.lineage.openExternal') || ''}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {node.hop && node.hop.transforms.length > 0 && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.transformsTitle') || 'Transforms'}{' '}
              ({node.hop.transforms.length})
            </h4>
            <ol className="space-y-1">
              {node.hop.transforms.map((tr, i) => (
                <li
                  key={`${tr.name}-${i}`}
                  className="flex items-center gap-2 rounded-md border border-gray-100 px-2.5 py-1.5"
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[9px] font-semibold text-gray-500">
                    {i + 1}
                  </span>
                  <span className="truncate text-[11px] text-gray-700">
                    {tr.name}
                  </span>
                  <span className="ml-auto shrink-0 rounded bg-gray-50 px-1.5 py-0.5 font-mono text-[9px] text-gray-500">
                    {tr.type}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {node.hop && node.hop.inputs.length > 0 && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.inputsTitle') || 'Reads'} (
              {node.hop.inputs.length})
            </h4>
            <ul className="space-y-1">
              {node.hop.inputs.map((input, i) => (
                <li
                  key={`${input.transform}-${i}`}
                  className="rounded-md border border-gray-100 px-2.5 py-1.5"
                >
                  <p className="truncate text-[11px] font-medium text-gray-700">
                    {input.transform}
                  </p>
                  <p className="truncate text-[10px] text-gray-400">
                    {input.reference || humanize(input.kind)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tech?.custom_properties &&
          Object.keys(tech.custom_properties).length > 0 && (
            <section>
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                {t('dataProductDetails.lineage.propertiesTitle') ||
                  'Properties'}
              </h4>
              <KeyValueRows obj={tech.custom_properties} />
            </section>
          )}

        {tech?.external_url && (
          <a
            href={tech.external_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            {t('dataProductDetails.lineage.openInSource') || 'Open in source'}
          </a>
        )}

        {((node.datahub_relationships?.upstream?.length ?? 0) > 0 ||
          (node.datahub_relationships?.downstream?.length ?? 0) > 0) && (
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {t('dataProductDetails.lineage.datahubEdges') ||
                'DataHub relationships'}
            </h4>
            <ul className="space-y-1">
              {[
                ...node.datahub_relationships.upstream.map((r) => ({
                  ...r,
                  dir: '↑',
                })),
                ...node.datahub_relationships.downstream.map((r) => ({
                  ...r,
                  dir: '↓',
                })),
              ].map((r, i) => (
                <li
                  key={`${r.urn}-${i}`}
                  className="break-all rounded bg-gray-50 px-2 py-1 font-mono text-[10px] text-gray-500"
                >
                  {r.dir} {r.type} → {r.urn}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function buildNodes(
  data: DataProductLineageResponse,
  activeStage: LineageStage | null,
  onOpen: (stage: LineageStage) => void
): Node[] {
  const order = data.lineage.flow;
  const hopColumn = Math.max(0, order.indexOf('hop') - 1);
  let inputRow = 0;

  return data.lineage.nodes.map((n) => {
    const isInput = isHopInputStage(n.stage);
    const column = isInput ? hopColumn : Math.max(0, order.indexOf(n.stage));
    const row = isInput ? ++inputRow : 0;
    return {
      id: n.stage,
      type: 'stageNode',
      position: {
        x: column * (NODE_WIDTH + NODE_GAP),
        y: row * INPUT_ROW_GAP,
      },
      data: { node: n, isActive: activeStage === n.stage, onOpen },
      draggable: true,
    };
  });
}

function buildEdges(data: DataProductLineageResponse): Edge[] {
  return data.lineage.edges.map((e) => {
    const meta = stageMeta(e.upstream);
    const confirmed = e.datahub_confirmed;
    const stroke = confirmed ? meta.accent : '#cbd5e1';
    return {
      id: `${e.upstream}->${e.downstream}`,
      source: e.upstream,
      target: e.downstream,
      type: 'smoothstep',
      animated: confirmed,
      label: humanize(e.relationship),
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
      labelBgStyle: { fill: '#ffffff', fillOpacity: 0.92 },
      labelStyle: { fontSize: 10, fill: '#64748b', fontWeight: 600 },
      style: {
        stroke,
        strokeWidth: 1.75,
        strokeDasharray: confirmed ? undefined : '5 4',
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: stroke,
        width: 16,
        height: 16,
      },
      data: { description: e.description, confirmed },
    };
  });
}

function LineageFlow({
  data,
  onRefetch,
  isFetching,
}: {
  data: DataProductLineageResponse;
  onRefetch: () => void;
  isFetching: boolean;
}) {
  const { t } = useTranslation();
  const { setCenter, getNode } = useReactFlow();
  const [activeStage, setActiveStage] = useState<LineageStage | null>(null);

  const openNode = useCallback(
    (stage: LineageStage) => {
      setActiveStage(stage);
      const n = getNode(stage);
      if (n) {
        setCenter(n.position.x + NODE_WIDTH / 2, n.position.y + 60, {
          zoom: 1.05,
          duration: 500,
        });
      }
    },
    [getNode, setCenter]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(
    buildNodes(data, null, openNode)
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(buildEdges(data));

  useEffect(() => {
    setNodes(buildNodes(data, activeStage, openNode));
    setEdges(buildEdges(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    setNodes((nds) =>
      nds.map((nd) => ({
        ...nd,
        data: { ...nd.data, isActive: activeStage === nd.id },
      }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStage]);

  const summary = data.lineage.summary;
  const activeNode = useMemo(
    () => data.lineage.nodes.find((n) => n.stage === activeStage) || null,
    [data, activeStage]
  );

  return (
    <div className="relative flex h-full w-full">
      <div className="relative h-full flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onPaneClick={() => setActiveStage(null)}
          fitView
          fitViewOptions={{ padding: 0.28 }}
          minZoom={0.3}
          maxZoom={1.75}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
          className="bg-canvas"
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="#e5e7eb"
          />
          <Controls showInteractive={false} className="!shadow-sm" />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => stageMeta(n.id).accent}
            nodeStrokeWidth={0}
            nodeBorderRadius={3}
            maskColor="rgba(15,23,42,0.05)"
            className="!bg-white !shadow-sm"
          />

          <Panel position="top-right">
            <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur">
              <span className="text-[11px] font-medium text-gray-600">
                {t('dataProductDetails.lineage.resolvedOf', {
                  resolved: summary.stages_resolved_in_datahub,
                  total: summary.total_stages,
                }) ||
                  `${summary.stages_resolved_in_datahub}/${summary.total_stages} in DataHub`}
              </span>
              {!summary.datahub_auth_ok ? (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-600">
                  {t('dataProductDetails.lineage.authWarning') || 'Auth issue'}
                </span>
              ) : !summary.datahub_available ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                  {t('dataProductDetails.lineage.unreachableWarning') ||
                    'DataHub unreachable'}
                </span>
              ) : (summary.stages_absent_from_datahub ?? 0) > 0 ? (
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                  {t('dataProductDetails.lineage.absentWarning', {
                    count: summary.stages_absent_from_datahub,
                  }) || `${summary.stages_absent_from_datahub} not ingested`}
                </span>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                icon={RefreshCw}
                loading={isFetching}
                onClick={onRefetch}
                aria-label={t('buttons.refresh') || 'Refresh'}
                title={t('buttons.refresh') || 'Refresh'}
              />
            </div>
          </Panel>

          <Panel position="bottom-center">
            <div className="mb-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 rounded-lg border border-gray-200 bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur">
              <span className="inline-flex items-center gap-1.5 text-[10px] text-gray-500">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {t('dataProductDetails.lineage.statusResolved') || 'In DataHub'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] text-gray-500">
                <span className="h-1.5 w-1.5 rounded-full bg-gray-300" />
                {t('dataProductDetails.lineage.statusAbsent') || 'Not ingested'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] text-gray-500">
                <span className="h-px w-5 bg-slate-400" />
                {t('dataProductDetails.lineage.legendConfirmed') ||
                  'Confirmed edge'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] text-gray-500">
                <span
                  className="h-px w-5"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg,#cbd5e1 0 4px,transparent 4px 8px)',
                  }}
                />
                {t('dataProductDetails.lineage.legendInferred') ||
                  'Data-flow topology'}
              </span>
            </div>
          </Panel>
        </ReactFlow>
      </div>

      {activeNode && (
        <div className="h-full w-[340px] shrink-0 border-l border-gray-200 bg-white">
          <NodeDetail node={activeNode} onClose={() => setActiveStage(null)} />
        </div>
      )}
    </div>
  );
}

interface DataProductLineageProps {
  dataProductId?: string;
  dataProductName?: string;
}

export default function DataProductLineage({
  dataProductId,
  dataProductName,
}: DataProductLineageProps) {
  const { t } = useTranslation();

  const byId = useGetDataProductLineageQuery(dataProductId || '', {
    skip: !dataProductId,
  });
  const byName = useGetDataProductLineageByNameQuery(dataProductName || '', {
    skip: !!dataProductId || !dataProductName,
  });

  const query = dataProductId ? byId : byName;
  const { data, isLoading, isFetching, error, refetch } = query;

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-gray-500">
        {t('dataProductDetails.lineage.loading') || 'Loading lineage…'}
      </div>
    );
  }

  if (error) {
    const message =
      (error as any)?.data?.error ||
      (error as any)?.data?.detail ||
      t('dataProductDetails.lineage.error') ||
      'Unable to load lineage.';
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm">
        <span className="h-2 w-2 rounded-full bg-rose-500" />
        <p className="text-rose-600">{message}</p>
        <Button
          variant="primary"
          size="sm"
          icon={RefreshCw}
          onClick={() => refetch()}
          className="mt-1"
        >
          {t('buttons.retry') || 'Retry'}
        </Button>
      </div>
    );
  }

  if (!data || !data.lineage || data.lineage.nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-gray-500">
        {t('dataProductDetails.lineage.empty') ||
          'No lineage available for this data product yet.'}
      </div>
    );
  }

  // The graph read from DataHub; a backend older than it still gets the stage view.
  if (data.graph) {
    return <LineageGraphView graph={data.graph} />;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">
            {t('dataProductDetails.lineage.title') || 'Data Flow Lineage'}
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {t('dataProductDetails.lineage.subtitle') ||
              'Upstream → downstream flow across Airflow, MinIO, ClickHouse, the backend database and Superset.'}
          </p>
        </div>
      </div>
      <div className="h-[68vh] min-h-[540px] w-full">
        <ReactFlowProvider>
          <LineageFlow
            data={data}
            onRefetch={refetch}
            isFetching={isFetching}
          />
        </ReactFlowProvider>
      </div>
    </div>
  );
}
