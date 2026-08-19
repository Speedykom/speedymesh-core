import { Handle, Position } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

type OrganizationProps = {
  data: {
    organization: string;
    orgData: any;
    onNodeClick: (orgData: any) => void;
    agreementCount?: number;
  };
  selected?: boolean;
  id: string;
};

export default function OrganizationNode({
  data,
  selected,
}: OrganizationProps) {
  const { t } = useTranslation();
  const handleClick = () => {
    if (data.onNodeClick) {
      data.onNodeClick(data.orgData);
    }
  };

  const count = data.agreementCount ?? 0;

  return (
    <div
      onClick={handleClick}
      className={`bg-white w-48 rounded-xl border-2 cursor-pointer transition-all ${
        selected
          ? 'border-primary shadow-md ring-2 ring-primary/20'
          : 'border-gray-200 hover:border-primary/40'
      }`}
    >
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        style={{
          background: 'rgb(var(--color-primary))',
          width: 8,
          height: 8,
          border: '2px solid white',
        }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        style={{
          background: 'rgb(var(--color-primary))',
          width: 8,
          height: 8,
          border: '2px solid white',
        }}
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom"
        style={{
          background: 'rgb(var(--color-primary))',
          width: 8,
          height: 8,
          border: '2px solid white',
        }}
      />
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        style={{
          background: 'rgb(var(--color-primary))',
          width: 8,
          height: 8,
          border: '2px solid white',
        }}
      />

      <div className="flex items-center gap-2 p-3">
        <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
          <span className="text-white font-bold text-sm">
            {data.organization.charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] text-gray-400 uppercase tracking-wide">
            {t('OrgMap.organizationLabel')}
          </p>
          <p className="text-sm font-semibold text-gray-800 truncate">
            {data.organization}
          </p>
        </div>
      </div>

      {count > 0 && (
        <div className="border-t border-gray-100 mt-2 pt-2 px-3 pb-2">
          <p className="text-[10px] text-primary font-semibold">
            {t('OrgMap.agreementCount', { count })}
          </p>
        </div>
      )}
    </div>
  );
}
