import type {
  LineageGraph,
  LineageGraphEdge,
  LineageGraphNode,
  LineageLane,
} from '../interface';

/** The lanes of the lineage graph, left to right. */
export const LANE_ORDER: LineageLane[] = [
  'sources',
  'pipeline',
  'storage',
  'product',
  'consumers',
];

export type LineageNodeKind =
  | 'source'
  | 'airflowDag'
  | 'hopPipeline'
  | 'airflowTask'
  | 'minioStorage'
  | 'clickhouseStorage'
  | 'storage'
  | 'outputPort'
  | 'dataContract'
  | 'dataProduct'
  | 'chart'
  | 'dashboard'
  | 'consumerProduct'
  | 'generic';

export type LineageNodeComponent =
  | 'source'
  | 'pipeline'
  | 'storage'
  | 'product'
  | 'consumer'
  | 'generic';

export type LineageNodeIcon =
  | 'source'
  | 'airflow'
  | 'hop'
  | 'task'
  | 'minio'
  | 'clickhouse'
  | 'database'
  | 'port'
  | 'contract'
  | 'product'
  | 'chart'
  | 'dashboard';

export interface LineageNodeSizeContext {
  portCount?: number;
  taskCount?: number;
}

export interface LineageNodeKindDefinition {
  component: LineageNodeComponent;
  /** The lane the kind is drawn in; a kind without one (generic) keeps the lane the backend gave. */
  lane?: LineageLane;
  /** What a pipeline card counts under its name: Hop transforms or DAG tasks. */
  summary?: 'transforms' | 'tasks';
  icon: LineageNodeIcon;
  handles: { target: boolean; source: boolean };
  visible: boolean;
  matches: (node: LineageGraphNode) => boolean;
  size: (context: LineageNodeSizeContext) => {
    width: number;
    height: number;
  };
}

const fixedSize = (width: number, height: number) => () => ({
  width,
  height,
});

/**
 * The one extension point for lineage shapes. Rendering, layout, icons and
 * connection rules all read this registry, so an existing visual language can
 * accommodate a new backend kind with one entry.
 */
export const NODE_KINDS: Record<LineageNodeKind, LineageNodeKindDefinition> = {
  source: {
    component: 'source',
    lane: 'sources',
    icon: 'source',
    handles: { target: false, source: true },
    visible: true,
    matches: (node) => node.lane === 'sources' || node.type === 'source',
    size: fixedSize(184, 62),
  },
  // A DAG with a Hop task folds into that task's schedule badge; a DAG without
  // one is the pipeline card itself, its tasks as chips, so its edges stay drawn.
  airflowDag: {
    component: 'pipeline',
    summary: 'tasks',
    lane: 'pipeline',
    icon: 'airflow',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) =>
      node.type === 'dataFlow' ||
      (node.type === 'stage' && node.subtype === 'airflow'),
    size: ({ taskCount = 0 }) => ({
      width: 264,
      height: 116 + taskCount * 28,
    }),
  },
  hopPipeline: {
    component: 'pipeline',
    summary: 'transforms',
    lane: 'pipeline',
    icon: 'hop',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.subtype === 'hop',
    size: ({ taskCount = 0 }) => ({
      width: 264,
      height: 116 + taskCount * 28,
    }),
  },
  airflowTask: {
    component: 'pipeline',
    lane: 'pipeline',
    icon: 'task',
    handles: { target: false, source: false },
    visible: false,
    matches: (node) =>
      node.type === 'dataJob' ||
      (node.type === 'stage' && node.lane === 'pipeline'),
    size: fixedSize(0, 0),
  },
  minioStorage: {
    component: 'storage',
    lane: 'storage',
    icon: 'minio',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) =>
      node.lane === 'storage' &&
      (node.platform === 's3' || node.subtype === 'minio'),
    size: fixedSize(198, 72),
  },
  clickhouseStorage: {
    component: 'storage',
    lane: 'storage',
    icon: 'clickhouse',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) =>
      node.lane === 'storage' &&
      (node.platform === 'clickhouse' || node.subtype === 'clickhouse'),
    size: fixedSize(198, 72),
  },
  storage: {
    component: 'storage',
    lane: 'storage',
    icon: 'database',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.lane === 'storage',
    size: fixedSize(198, 72),
  },
  outputPort: {
    component: 'product',
    lane: 'product',
    icon: 'port',
    handles: { target: true, source: false },
    visible: false,
    matches: (node) => node.subtype === 'logical',
    size: fixedSize(0, 0),
  },
  dataContract: {
    component: 'product',
    lane: 'product',
    icon: 'contract',
    handles: { target: false, source: false },
    visible: false,
    matches: (node) => node.type === 'dataContract',
    size: fixedSize(0, 0),
  },
  dataProduct: {
    component: 'product',
    lane: 'product',
    icon: 'product',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.type === 'dataProduct' && node.lane === 'product',
    size: ({ portCount = 0 }) => ({
      width: 304,
      height: 126 + Math.max(1, portCount) * 54,
    }),
  },
  chart: {
    component: 'consumer',
    lane: 'consumers',
    icon: 'chart',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.type === 'chart',
    size: fixedSize(188, 74),
  },
  dashboard: {
    component: 'consumer',
    lane: 'consumers',
    icon: 'dashboard',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.type === 'dashboard',
    size: fixedSize(188, 74),
  },
  consumerProduct: {
    component: 'consumer',
    lane: 'consumers',
    icon: 'product',
    handles: { target: true, source: true },
    visible: true,
    matches: (node) => node.type === 'dataProduct' && node.lane === 'consumers',
    size: fixedSize(188, 74),
  },
  generic: {
    component: 'generic',
    icon: 'database',
    handles: { target: true, source: true },
    visible: true,
    matches: () => true,
    size: fixedSize(216, 92),
  },
};

/**
 * The order kinds are tried in: kinds named by the node's type or subtype
 * first, kinds that only read the lane last, so a chart that arrives with
 * the sources or storage lane is still a chart.
 */
export const KIND_PRECEDENCE: LineageNodeKind[] = [
  'hopPipeline',
  'airflowDag',
  'airflowTask',
  'outputPort',
  'dataContract',
  'dataProduct',
  'consumerProduct',
  'chart',
  'dashboard',
  'minioStorage',
  'clickhouseStorage',
  'source',
  'storage',
  'generic',
];

export function lineageNodeKind(node: LineageGraphNode): LineageNodeKind {
  return (
    KIND_PRECEDENCE.find((kind) => NODE_KINDS[kind].matches(node)) ?? 'generic'
  );
}

/** The lane a shape is placed in: the registry's for its kind, else the backend's. */
export function lineageNodeLane(node: LineageGraphNode): LineageLane {
  return NODE_KINDS[lineageNodeKind(node)].lane ?? node.lane;
}

export function lineageNodeSize(
  node: LineageGraphNode,
  context: LineageNodeSizeContext = {}
) {
  return NODE_KINDS[lineageNodeKind(node)].size(context);
}

/** A defensive card title: backend URNs are identifiers, never user-facing names. */
export function lineageNodeTitle(node: LineageGraphNode): string {
  const name = node.name?.trim() ?? '';
  if (!name.startsWith('urn:li:')) return name;

  if (name.startsWith('urn:li:dataFlow:(')) {
    const parts = name.slice('urn:li:dataFlow:('.length, -1).split(',');
    if (parts.length === 3 && parts[1]?.trim()) return parts[1].trim();
  }
  const trailingName = name.match(/,([^,)]+)\)$/)?.[1]?.trim();
  return trailingName && !trailingName.startsWith('urn:li:')
    ? trailingName
    : node.type;
}

export const portHandleId = (portUrn: string) => `port:${portUrn}`;
/** The handle of a task chip inside a pipeline card: its edges start and end on the chip. */
export const taskHandleId = (taskId: string) => `task:${taskId}`;

export interface PortAttachment {
  name: string;
  handleId: string;
  node: LineageGraphNode;
  contract?: LineageGraphNode;
}

export interface PipelineAttachment {
  flow?: LineageGraphNode;
  tasks: LineageGraphNode[];
  schedule: string | null;
}

export interface PresentationEdge extends LineageGraphEdge {
  sourceHandle?: string;
  targetHandle?: string;
}

export interface LineagePresentation {
  nodes: LineageGraphNode[];
  edges: PresentationEdge[];
  portsByProduct: Map<string, PortAttachment[]>;
  pipelineByNode: Map<string, PipelineAttachment>;
}

/** Fold orchestration, ports and contracts into the things they annotate. */
export function presentLineage(
  nodes: LineageGraphNode[],
  edges: LineageGraphEdge[]
): LineagePresentation {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const portsByProduct = new Map<string, PortAttachment[]>();
  const portProduct = new Map<string, string>();
  const contractForPort = new Map<string, LineageGraphNode>();

  for (const edge of edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (
      from &&
      to &&
      lineageNodeKind(from) === 'dataContract' &&
      lineageNodeKind(to) === 'outputPort'
    ) {
      contractForPort.set(to.id, from);
    }
  }

  for (const product of nodes.filter(
    (node) => lineageNodeKind(node) === 'dataProduct'
  )) {
    const ports = (product.ports ?? []).flatMap((port) => {
      const portNode = byId.get(port.urn);
      if (!portNode || lineageNodeKind(portNode) !== 'outputPort') return [];
      portProduct.set(portNode.id, product.id);
      const contract = contractForPort.get(portNode.id);
      if (contract) portProduct.set(contract.id, product.id);
      return [
        {
          name: port.name,
          handleId: portHandleId(port.urn),
          node: portNode,
          contract,
        },
      ];
    });
    portsByProduct.set(product.id, ports);
  }

  const flows = nodes.filter((node) => lineageNodeKind(node) === 'airflowDag');
  const pipelineByNode = new Map<string, PipelineAttachment>();
  const foldedPipelineTarget = new Map<string, string>();
  for (const flow of flows) {
    const tasks = nodes.filter((node) => node.flow_id === flow.id);
    const hop = tasks.find((node) => lineageNodeKind(node) === 'hopPipeline');
    if (!hop) continue;
    const otherTasks = tasks.filter((node) => node.id !== hop.id);
    pipelineByNode.set(hop.id, {
      flow,
      tasks: otherTasks,
      schedule: flow.schedule ?? null,
    });
    foldedPipelineTarget.set(flow.id, hop.id);
    for (const task of otherTasks) foldedPipelineTarget.set(task.id, hop.id);
  }
  for (const flow of flows) {
    if (foldedPipelineTarget.has(flow.id)) continue;
    const tasks = nodes.filter((node) => node.flow_id === flow.id);
    pipelineByNode.set(flow.id, {
      flow,
      tasks,
      schedule: flow.schedule ?? null,
    });
    for (const task of tasks) foldedPipelineTarget.set(task.id, flow.id);
  }
  for (const hop of nodes.filter(
    (node) => lineageNodeKind(node) === 'hopPipeline'
  )) {
    if (!pipelineByNode.has(hop.id)) {
      pipelineByNode.set(hop.id, { tasks: [], schedule: null });
    }
  }

  // Every folded task is a chip on its card; the flow itself carries no data edge.
  const chips = new Set(
    Array.from(pipelineByNode.values()).flatMap((pipeline) =>
      pipeline.tasks.map((task) => task.id)
    )
  );
  const visible = nodes.filter(
    (node) =>
      NODE_KINDS[lineageNodeKind(node)].visible &&
      !foldedPipelineTarget.has(node.id)
  );
  const visibleIds = new Set(visible.map((node) => node.id));
  const pairs = new Set<string>();
  const presentedEdges: PresentationEdge[] = [];
  for (const edge of edges) {
    const rawFrom = byId.get(edge.from);
    const rawTo = byId.get(edge.to);
    if (!rawFrom || !rawTo) continue;

    const source =
      portProduct.get(edge.from) ??
      foldedPipelineTarget.get(edge.from) ??
      edge.from;
    const target =
      portProduct.get(edge.to) ?? foldedPipelineTarget.get(edge.to) ?? edge.to;
    if (
      source === target ||
      !visibleIds.has(source) ||
      !visibleIds.has(target)
    ) {
      continue;
    }
    // A task chip keeps its own edges, so a task beside the Hop pipeline is
    // never drawn as if Hop read or wrote its data.
    const sourceHandle = chips.has(rawFrom.id)
      ? taskHandleId(rawFrom.id)
      : undefined;
    const targetHandle =
      lineageNodeKind(rawTo) === 'outputPort'
        ? portHandleId(rawTo.id)
        : chips.has(rawTo.id)
          ? taskHandleId(rawTo.id)
          : undefined;
    const pair = [source, target, sourceHandle ?? '', targetHandle ?? ''].join(
      '\u0000'
    );
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    presentedEdges.push({
      ...edge,
      from: source,
      to: target,
      sourceHandle,
      targetHandle,
    });
  }

  return {
    nodes: visible,
    edges: presentedEdges,
    portsByProduct,
    pipelineByNode,
  };
}

export interface LayoutOptions {
  laneGap: number;
  rowGap: number;
  headerHeight: number;
}

export interface LaneLayout {
  lane: LineageLane;
  x: number;
  width: number;
  count: number;
}

export interface LineageLayout {
  lanes: LaneLayout[];
  positions: Record<string, { x: number; y: number }>;
  sizes: Record<string, { width: number; height: number }>;
  width: number;
  height: number;
}

const sizeContext = (
  node: LineageGraphNode,
  presentation: LineagePresentation
): LineageNodeSizeContext => ({
  portCount: presentation.portsByProduct.get(node.id)?.length ?? 0,
  taskCount: presentation.pipelineByNode.get(node.id)?.tasks.length ?? 0,
});

/** Place every visible shape in its lane using the registry dimensions. */
export function layoutLineage(
  graph: Pick<LineageGraph, 'nodes' | 'edges'>,
  options: LayoutOptions,
  prepared?: LineagePresentation
): LineageLayout {
  const presentation = prepared ?? presentLineage(graph.nodes, graph.edges);
  const sizes = Object.fromEntries(
    presentation.nodes.map((node) => [
      node.id,
      lineageNodeSize(node, sizeContext(node, presentation)),
    ])
  );
  const upstreamOf = new Map<string, string[]>();
  for (const edge of presentation.edges) {
    upstreamOf.set(edge.to, [...(upstreamOf.get(edge.to) ?? []), edge.from]);
  }

  const rowOf = new Map<string, number>();
  const columns: {
    lane: LineageLane;
    nodes: LineageGraphNode[];
    width: number;
  }[] = [];
  for (const lane of LANE_ORDER) {
    const inLane = presentation.nodes.filter(
      (node) => lineageNodeLane(node) === lane
    );
    const keyed = inLane.map((node, index) => {
      const rows = (upstreamOf.get(node.id) ?? [])
        .map((id) => rowOf.get(id))
        .filter((row): row is number => row !== undefined);
      const key = rows.length
        ? rows.reduce((sum, row) => sum + row, 0) / rows.length
        : index;
      return { node, key, index };
    });
    keyed.sort((a, b) => a.key - b.key || a.index - b.index);
    keyed.forEach(({ node }, row) => rowOf.set(node.id, row));
    const laneNodes = keyed.map(({ node }) => node);
    columns.push({
      lane,
      nodes: laneNodes,
      width: Math.max(184, ...laneNodes.map((node) => sizes[node.id].width)),
    });
  }

  const laneHeight = (laneNodes: LineageGraphNode[]) =>
    laneNodes.reduce((sum, node) => sum + sizes[node.id].height, 0) +
    Math.max(0, laneNodes.length - 1) * options.rowGap;
  const tallest = Math.max(
    0,
    ...columns.map(({ nodes: laneNodes }) => laneHeight(laneNodes))
  );

  const positions: LineageLayout['positions'] = {};
  let x = 0;
  const lanes: LaneLayout[] = columns.map(
    ({ lane, nodes: laneNodes, width }) => {
      let y = options.headerHeight + (tallest - laneHeight(laneNodes)) / 2;
      for (const node of laneNodes) {
        positions[node.id] = { x, y };
        y += sizes[node.id].height + options.rowGap;
      }
      const result = { lane, x, width, count: laneNodes.length };
      x += width + options.laneGap;
      return result;
    }
  );

  return {
    lanes,
    positions,
    sizes,
    width: Math.max(0, x - options.laneGap),
    height: options.headerHeight + tallest,
  };
}

/**
 * The canvas id of a drawn edge. Both handles are part of it: two task chips
 * on one card writing to the same table are two edges, and an id without the
 * source handle would let React Flow draw only one of them.
 */
export function presentationEdgeId(edge: PresentationEdge): string {
  return [
    edge.from,
    edge.sourceHandle ?? '',
    edge.to,
    edge.targetHandle ?? '',
  ].join('->');
}

/** The graph's visible data path after annotations have been folded. */
export function dataPathEdges(
  nodes: LineageGraphNode[],
  edges: LineageGraphEdge[]
): PresentationEdge[] {
  return presentLineage(nodes, edges).edges;
}

const PLATFORM_LABELS: Record<string, string> = {
  s3: 'MinIO',
  clickhouse: 'ClickHouse',
  airflow: 'Airflow',
  hop: 'Apache Hop',
  superset: 'Superset',
  postgres: 'PostgreSQL',
  http: 'HTTP',
  file: 'File',
};

/** The platform badge text, including the deployment's own brand. */
export function lineagePlatformLabel(
  platform: string,
  appName: string
): string {
  if (platform === 'speedymesh') return appName;
  return PLATFORM_LABELS[platform] ?? (platform || '—');
}

// What Airflow and the DataHub plugin write for a DAG that only runs when triggered.
const MANUAL_SCHEDULES = new Set(['none', 'null', 'nulltimetable', 'manual']);

/**
 * What the schedule badge says. Nothing recorded is unknown, never manual:
 * a DAG DataHub has not seen and a product without a saved schedule say
 * nothing about how the DAG is triggered. Manual only when the source says so.
 */
export function scheduleBadge(schedule: string | null | undefined): {
  kind: 'unknown' | 'manual' | 'scheduled';
  value: string;
} {
  const value = (schedule ?? '').trim();
  if (!value) return { kind: 'unknown', value: '' };
  if (MANUAL_SCHEDULES.has(value.toLowerCase()))
    return { kind: 'manual', value };
  return { kind: 'scheduled', value };
}

/**
 * The text a contract chip carries: who holds the contract (the deployment,
 * from the contract's own platform), its name, status and last validation.
 */
export function contractChipTitle(
  contract: Pick<LineageGraphNode, 'name' | 'platform'>,
  appName: string,
  status: string,
  validation: string
): string {
  return [
    lineagePlatformLabel(contract.platform, appName),
    contract.name,
    status,
    validation,
  ].join(' · ');
}

export function fallbackMessage(
  reason: string | null | undefined
): 'notYet' | 'tooLarge' | 'outage' | 'disabled' {
  // DataHub switched off in the manifest is configuration, not an outage.
  if (reason === 'datahub_not_configured') return 'disabled';
  if (reason === 'product_not_in_datahub') return 'notYet';
  if (reason === 'lineage_too_large') return 'tooLarge';
  return 'outage';
}

/** Preserve React Flow measurements and dragged positions across data updates. */
export function keepCanvasState<
  N extends { id: string; parentId?: string; position: unknown },
>(current: N[], next: N[]): N[] {
  const currentById = new Map(current.map((node) => [node.id, node]));
  return next.map((node) => {
    const existing = currentById.get(node.id);
    if (!existing || existing.parentId !== node.parentId) return node;
    return { ...existing, ...node, position: existing.position };
  });
}

/** The selected shape and everything upstream and downstream of it. */
export function relatedIds(edges: LineageGraphEdge[], id: string): Set<string> {
  const related = new Set<string>([id]);
  const walk = (start: string, next: (edge: LineageGraphEdge) => string[]) => {
    const queue = [start];
    const seen = new Set<string>([start]);
    while (queue.length) {
      const current = queue.shift() as string;
      for (const edge of edges) {
        const [from, to] = next(edge);
        if (from === current && !seen.has(to)) {
          seen.add(to);
          related.add(to);
          queue.push(to);
        }
      }
    }
  };
  walk(id, (edge) => [edge.from, edge.to]);
  walk(id, (edge) => [edge.to, edge.from]);
  return related;
}
