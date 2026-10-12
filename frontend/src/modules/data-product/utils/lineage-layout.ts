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

export interface LayoutOptions {
  cardWidth: number;
  cardHeight: number;
  laneGap: number;
  rowGap: number;
  headerHeight: number;
  /** A card's height when it differs from cardHeight (a product with ports). */
  heightOf?: (node: LineageGraphNode) => number;
}

export interface LaneLayout {
  lane: LineageLane;
  x: number;
  count: number;
}

export interface LineageLayout {
  lanes: LaneLayout[];
  positions: Record<string, { x: number; y: number }>;
  width: number;
  height: number;
}

export interface PipelineGroups {
  topLevelNodes: LineageGraphNode[];
  tasksByFlow: Map<string, LineageGraphNode[]>;
}

/** Tasks remain edge targets, but are laid out inside their flow card. */
export function groupPipelineNodes(nodes: LineageGraphNode[]): PipelineGroups {
  const ids = new Set(nodes.map((node) => node.id));
  const tasksByFlow = new Map<string, LineageGraphNode[]>();
  const topLevelNodes: LineageGraphNode[] = [];
  for (const node of nodes) {
    if (node.flow_id && ids.has(node.flow_id)) {
      tasksByFlow.set(node.flow_id, [
        ...(tasksByFlow.get(node.flow_id) ?? []),
        node,
      ]);
    } else {
      topLevelNodes.push(node);
    }
  }
  return { topLevelNodes, tasksByFlow };
}

/** Keep the data path, drop orchestration links, and draw one edge per pair. */
export function dataPathEdges(
  nodes: LineageGraphNode[],
  edges: LineageGraphEdge[]
): LineageGraphEdge[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const pairs = new Set<string>();
  return edges.filter((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return false;
    if (from.lane === 'pipeline' && to.lane === 'pipeline') return false;
    const pair = `${edge.from}\u0000${edge.to}`;
    if (pairs.has(pair)) return false;
    pairs.add(pair);
    return true;
  });
}

/**
 * Places every card in its lane's column. Inside a lane, a card sits near the
 * cards it reads from in the lanes to its left (the mean of their rows), so
 * edges cross as little as they can; a card with nothing to its left keeps
 * the order the backend sent. Lanes are centred on the tallest one.
 */
export function layoutLineage(
  graph: Pick<LineageGraph, 'nodes' | 'edges'>,
  options: LayoutOptions
): LineageLayout {
  const { topLevelNodes } = groupPipelineNodes(graph.nodes);
  const heightOf = options.heightOf ?? (() => options.cardHeight);
  const upstreamOf = new Map<string, string[]>();
  for (const edge of graph.edges) {
    upstreamOf.set(edge.to, [...(upstreamOf.get(edge.to) ?? []), edge.from]);
  }

  const rowOf = new Map<string, number>();
  const columns: {
    lane: LineageLane;
    nodes: LineageGraphNode[];
    count: number;
  }[] = [];
  for (const lane of LANE_ORDER) {
    const inLane = topLevelNodes.filter((node) => node.lane === lane);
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
    columns.push({
      lane,
      nodes: keyed.map(({ node }) => node),
      count: graph.nodes.filter((node) => node.lane === lane).length,
    });
  }

  const laneHeight = (nodes: LineageGraphNode[]) =>
    nodes.reduce((sum, node) => sum + heightOf(node), 0) +
    Math.max(0, nodes.length - 1) * options.rowGap;
  const tallest = Math.max(0, ...columns.map(({ nodes }) => laneHeight(nodes)));

  const positions: LineageLayout['positions'] = {};
  const lanes: LaneLayout[] = columns.map(({ lane, nodes, count }, column) => {
    const x = column * (options.cardWidth + options.laneGap);
    let y = options.headerHeight + (tallest - laneHeight(nodes)) / 2;
    for (const node of nodes) {
      positions[node.id] = { x, y };
      y += heightOf(node) + options.rowGap;
    }
    return { lane, x, count };
  });

  return {
    lanes,
    positions,
    width:
      LANE_ORDER.length * options.cardWidth +
      (LANE_ORDER.length - 1) * options.laneGap,
    height: options.headerHeight + tallest,
  };
}

const PLATFORM_LABELS: Record<string, string> = {
  s3: 'MinIO',
  clickhouse: 'ClickHouse',
  airflow: 'Airflow',
  hop: 'Apache Hop',
  superset: 'Superset',
  postgres: 'PostgreSQL',
  datahub: 'DataHub',
  http: 'HTTP',
  file: 'File',
};

/**
 * A platform badge's text. DataHub calls the portal's own platform
 * "speedymesh" in every deployment; the badge shows the deployment's name.
 */
export function lineagePlatformLabel(
  platform: string,
  appName: string
): string {
  if (platform === 'speedymesh') return appName;
  return PLATFORM_LABELS[platform] ?? (platform || '—');
}

/**
 * Which message explains the fixed stages: the product is not in the
 * catalogue yet, its lineage is past the size the view reads, or the
 * catalogue could not be asked (unreachable, not configured, any other reason).
 */
export function fallbackMessage(
  reason: string | null | undefined
): 'notYet' | 'tooLarge' | 'outage' | 'disabled' {
  // DataHub switched off in the manifest is configuration, not an outage.
  if (reason === 'datahub_not_configured') return 'disabled';
  if (reason === 'product_not_in_datahub') return 'notYet';
  if (reason === 'lineage_too_large') return 'tooLarge';
  return 'outage';
}

/**
 * The next nodes for the canvas, keeping what the canvas learned about the
 * ones it already shows. React Flow keeps a node hidden until it has measured
 * it; a fresh node object carries no measurement, and a card whose size did
 * not change is never measured again, so replacing the objects on a click
 * would leave every card hidden. A dragged position is kept too, as long as
 * the card stays in the same parent.
 */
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

/** The card and everything upstream and downstream of it, for highlighting a path. */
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
