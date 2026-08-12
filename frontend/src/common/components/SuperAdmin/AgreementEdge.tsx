import React from 'react';
import { EdgeProps, getBezierPath } from '@xyflow/react';

type AgreementEdgeData = Record<string, unknown> & {
  agreements: any[];
  onEdgeClick?: (agreements: any[]) => void;
  isSample?: boolean;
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

  const edgeData = data as AgreementEdgeData;
  const isSample = edgeData?.isSample ?? false;
  const count = edgeData?.agreements?.length ?? 0;

  const labelX = (sourceX + targetX) / 2;
  const labelY = (sourceY + targetY) / 2;

  const handleEdgeClick = (event: React.MouseEvent) => {
    event.stopPropagation();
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
        strokeWidth={isSample ? 1.5 : 2.5}
        strokeDasharray={isSample ? '6 4' : undefined}
        markerEnd={markerEnd}
        // stroke goes through `style`, not the SVG attribute: CSS variables
        // are not resolved inside presentation attributes.
        style={{
          ...style,
          cursor: 'pointer',
          stroke: isSample
            ? 'rgb(var(--color-primary-300))'
            : 'rgb(var(--color-primary))',
        }}
        onClick={handleEdgeClick}
      />
      {!isSample && (
        <foreignObject
          width={80}
          height={22}
          x={labelX - 40}
          y={labelY - 11}
          onClick={handleEdgeClick}
        >
          <div className="px-2 py-0.5 bg-primary text-white text-[10px] font-semibold rounded-full shadow-sm text-center">
            {count} agreement{count !== 1 ? 's' : ''}
          </div>
        </foreignObject>
      )}
    </>
  );
}
