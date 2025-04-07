import { Handle, Position, useNodeId, useEdges } from '@xyflow/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

type OrganizationProps = {
  data: {
    organization: string;
  };
  selected?: boolean;
};

export default function OrganizationNode({
  data,
  selected,
}: OrganizationProps) {
  const [focus, setFocus] = useState<boolean>(false);
  const { t } = useTranslation();
  const nodeId = useNodeId();
  const edges = useEdges();

  const isSource = edges.some((edge) => edge.source === nodeId);
  const isTarget = edges.some((edge) => edge.target === nodeId);

  return (
    <div
      onClick={() => {
        setFocus(!focus);
      }}
      className={`border border-blue-600 !rounded-xl w-52 h-24 ${focus || selected ? 'border-[2px]' : ''}`}
    >
      <div className="border-blue-600 rounded-t-xl pl-3 h-1/4 uppercase bg-blue-400 font-light flex items-center text-[10px] text-white">
        {t('accessManagement.team')}
      </div>
      <div className="border-blue-600 rounded-b-xl pl-3 h-3/4 bg-slate-100 flex flex-col justify-center">
        <p className="font-bold text-lg">{data.organization}</p>
        {/* {data.dataProductsCount > 0 ? (
                    <p>{data.dataProductsCount} Data Products</p>
                ) : null} */}
      </div>

      {isSource && (
        <Handle type="source" position={Position.Right} id="source" />
      )}
      {isTarget && (
        <Handle type="target" position={Position.Left} id="target" />
      )}
    </div>
  );
}
