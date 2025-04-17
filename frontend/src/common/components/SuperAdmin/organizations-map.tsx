import { useGetOrganizationsMapQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import { ReactFlow, Controls, Edge, Node, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useState } from 'react';
import OrganizationNode from './OrganizationNode';
import { useTranslation } from 'react-i18next';
import AgreementEdge from './AgreementEdge';
import AgreementDialog from './AgreementDialog';

export default function OrganizationsMap() {
  const { t } = useTranslation();
  const { data } = useGetOrganizationsMapQuery();
  const [selectedOrg, setSelectedOrg] = useState<{
    name: string;
    path: string;
    id: string;
  } | null>(null);
  const [selectedAgreements, setSelectedAgreements] = useState<any[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  if (!data) {
    return <div></div>;
  }

  const {
    organizations = [],
    data_product_count = 0,
    data_contract_count = 0,
    agreements = [],
  } = data;

  const COLS = 3;
  const ROWS = Math.ceil(organizations.length / COLS);
  const NODE_WIDTH = 180;
  const NODE_HEIGHT = 100;
  const HORIZONTAL_GAP = 150;
  const VERTICAL_GAP = 100;
  const totalWidth = COLS * NODE_WIDTH + (COLS - 1) * HORIZONTAL_GAP;
  const totalHeight = ROWS * NODE_HEIGHT + (ROWS - 1) * VERTICAL_GAP;
  const startX = -totalWidth / 2;
  const startY = -totalHeight / 2;

  const orgNameToId = organizations.reduce(
    (acc: Record<string, string>, org: any) => {
      acc[org.name] = org.id;
      return acc;
    },
    {}
  );

  const nodePositions: Record<string, { x: number; y: number }> = {};

  const nodes: Node[] = organizations.map(
    (org: { id: string; name: any }, index: number) => {
      const row = Math.floor(index / COLS);
      const col = index % COLS;

      const x = startX + col * (NODE_WIDTH + HORIZONTAL_GAP);
      const y = startY + row * (NODE_HEIGHT + VERTICAL_GAP);

      nodePositions[org.id] = { x, y };

      return {
        id: org.id,
        type: 'organizationNode',
        position: { x, y },
        data: {
          organization: org.name,
          orgData: org,
          onNodeClick: (orgData: {
            name: string;
            path: string;
            id: string;
          }) => {
            setSelectedOrg(orgData);
          },
        },
        selected: selectedOrg?.id === org.id || false,
      };
    }
  );

  const getOptimalHandlePositions = (
    sourcePos: { x: number; y: number },
    targetPos: { x: number; y: number }
  ) => {
    const dx = targetPos.x - sourcePos.x;
    const dy = targetPos.y - sourcePos.y;

    if (Math.abs(dx) > Math.abs(dy)) {
      return {
        sourceHandle: dx > 0 ? 'right' : 'left',
        targetHandle: dx > 0 ? 'left' : 'right',
        sourcePosition: dx > 0 ? Position.Right : Position.Left,
        targetPosition: dx > 0 ? Position.Left : Position.Right,
      };
    } else {
      return {
        sourceHandle: dy > 0 ? 'bottom' : 'top',
        targetHandle: dy > 0 ? 'top' : 'bottom',
        sourcePosition: dy > 0 ? Position.Bottom : Position.Top,
        targetPosition: dy > 0 ? Position.Top : Position.Bottom,
      };
    }
  };

  const edges: Edge[] = [];

  if (agreements.length === 0 && organizations.length >= 2) {
    const sourceId = organizations[0].id;
    const targetId = organizations[1].id;

    const sourcePos = nodePositions[sourceId];
    const targetPos = nodePositions[targetId];

    const { sourceHandle, targetHandle } = getOptimalHandlePositions(
      sourcePos,
      targetPos
    );

    edges.push({
      id: 'sample-edge',
      source: sourceId,
      target: targetId,
      sourceHandle: sourceHandle,
      targetHandle: targetHandle,
      type: 'agreementEdge',
      animated: true,
      data: {
        agreements: [
          {
            resource_name: 'Sample Agreement',
            direction: `${organizations[0].name} → ${organizations[1].name}`,
            status: 'SAMPLE',
          },
        ],
        onEdgeClick: (agreements: any[]) => {
          setSelectedAgreements(agreements);
          setIsDialogOpen(true);
        },
      },
    });
  } else {
    agreements.forEach((agreementGroup) => {
      const [sourceOrgName, targetOrgName] = agreementGroup.organization_pair;
      const sourceId = orgNameToId[sourceOrgName];
      const targetId = orgNameToId[targetOrgName];

      if (sourceId && targetId) {
        const sourcePos = nodePositions[sourceId];
        const targetPos = nodePositions[targetId];

        const { sourceHandle, targetHandle } = getOptimalHandlePositions(
          sourcePos,
          targetPos
        );

        edges.push({
          id: `e-${sourceId}-${targetId}`,
          source: sourceId,
          target: targetId,
          sourceHandle: sourceHandle,
          targetHandle: targetHandle,
          type: 'agreementEdge',
          animated: false,
          data: {
            agreements: agreementGroup.agreements,
            onEdgeClick: (agreements: any[]) => {
              setSelectedAgreements(agreements);
              setIsDialogOpen(true);
            },
          },
        });
      }
    });
  }

  const nodeTypes = { organizationNode: OrganizationNode };
  const edgeTypes = { agreementEdge: AgreementEdge };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setSelectedAgreements([]);
  };

  return (
    <div>
      <div className="flex flex-row gap-x-1 h-[450px]">
        <div className="w-[60%] h-full">
          <div className="w-full h-full border rounded-md">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              fitView
              minZoom={0.1}
              maxZoom={2}
              panOnDrag={true}
              defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
              nodesDraggable={false}
              proOptions={{ hideAttribution: true }}
            >
              <Controls
                showZoom={true}
                showFitView={true}
                showInteractive={false}
              />
            </ReactFlow>
          </div>
        </div>
        <div className="w-[40%] h-full space-y-1">
          <Card className="h-full p-4">
            {selectedOrg ? (
              <div className="flex flex-col h-full">
                <div>
                  <p className="text-lg font-medium">
                    {t('OrgMap.organizationName')}
                  </p>
                  <p className="text-xs">{selectedOrg.name}</p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">{t('OrgMap.groupPath')}</p>
                  <p className="text-xs">{selectedOrg.path}</p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('OrgMap.uniqueIdentifier')}
                  </p>
                  <p className="text-xs">{selectedOrg.id}</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div>
                  <p className="text-lg font-medium">
                    {t('menu.dataProducts')}
                  </p>
                  <p className="text-xs">{data_product_count}</p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('menu.dataContracts')}
                  </p>
                  <p className="text-xs">{data_contract_count}</p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('dataContract.consumers')}
                  </p>
                  <p className="text-xs">{organizations.length}</p>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <AgreementDialog
        isOpen={isDialogOpen}
        onClose={handleCloseDialog}
        agreements={selectedAgreements}
      />
    </div>
  );
}
