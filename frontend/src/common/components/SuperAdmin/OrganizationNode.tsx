import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { Handle, Position } from '@xyflow/react';

type OrganizationProps = {
  data: {
    organization: string;
    orgData: any;
    onNodeClick: (orgData: any) => void;
  };
  selected?: boolean;
  id: string;
};

export default function OrganizationNode({
  data,
  selected,
}: OrganizationProps) {
  const [focus, setFocus] = useState<boolean>(false);
  const { t } = useTranslation();

  useEffect(() => {
    if (!selected) {
      setFocus(false);
    }
  }, [selected]);

  const handleClick = () => {
    setFocus(true);
    if (data.onNodeClick) {
      data.onNodeClick(data.orgData);
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`border border-accent rounded-xl w-52 h-24 ${
        focus || selected ? 'border-2' : ''
      }`}
    >
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        style={{ background: '#2563eb', width: 8, height: 8 }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        style={{ background: '#2563eb', width: 8, height: 8 }}
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom"
        style={{ background: '#2563eb', width: 8, height: 8 }}
      />
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        style={{ background: '#2563eb', width: 8, height: 8 }}
      />

      <div className="border-accent rounded-t-xl pl-3 h-1/4 uppercase bg-accent font-light flex items-center text-[10px] text-white">
        {t('adminsManagement.organizationHeader')}
      </div>
      <div className="border-accent rounded-b-xl pl-3 h-3/4 bg-slate-100 flex flex-col justify-center">
        <p className="font-bold text-lg">{data.organization}</p>
      </div>
    </div>
  );
}
