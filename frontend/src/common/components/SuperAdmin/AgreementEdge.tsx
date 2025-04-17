import { EdgeProps, getBezierPath } from '@xyflow/react';

type AgreementEdgeData = Record<string, unknown> & {
  agreements: any[];
  onEdgeClick?: (agreements: any[]) => void;
};

export default function AgreementEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  data,
}: EdgeProps) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.2,
  });

  const labelX = (sourceX + targetX) / 2;
  const labelY = (sourceY + targetY) / 2;

  const handleEdgeClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    const edgeData = data as AgreementEdgeData;
    if (edgeData?.onEdgeClick && typeof edgeData.onEdgeClick === 'function') {
      edgeData.onEdgeClick(edgeData.agreements);
    }
  };

  return (
    <>
      <path
        id={id}
        d={edgePath}
        className="react-flow__edge-path z-50"
        strokeWidth={3}
        stroke="#394f51"
        markerEnd={markerEnd}
        style={{ ...style, cursor: 'pointer' }}
        onClick={handleEdgeClick}
      />
      <foreignObject
        width={90}
        height={24}
        x={labelX - 40}
        y={labelY - 17}
        onClick={handleEdgeClick}
      >
        <div className="text-[10px] rounded text-center shadow-sm font-semibold text-green-900">
          {(data as AgreementEdgeData).agreements?.length || 0} Agreements
        </div>
      </foreignObject>
    </>
  );
}
