'use client';

import { useGetOrganizationsMapQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import {
  ReactFlow,
  Controls,
  type Edge,
  type Node,
  Position,
  Background,
  BackgroundVariant,
} from '@xyflow/react';
import OrganizationNode from './OrganizationNode';
import { useTranslation } from 'react-i18next';
import AgreementEdge from './AgreementEdge';
import AgreementDialog from './AgreementDialog';
import { useCallback, useMemo, useState } from 'react';

interface Organization {
  id: string;
  name: string;
  path: string;
}

interface Agreement {
  resource_name: string;
  direction: string;
  status: string;
}

const useNodePositioning = (organizations: Organization[]) => {
  return useMemo(() => {
    const COLS = Math.max(3, Math.ceil(Math.sqrt(organizations.length)));
    const ROWS = Math.ceil(organizations.length / COLS);
    const NODE_WIDTH = 200;
    const NODE_HEIGHT = 120;
    const HORIZONTAL_GAP = 180;
    const VERTICAL_GAP = 140;

    const totalWidth = COLS * NODE_WIDTH + (COLS - 1) * HORIZONTAL_GAP;
    const totalHeight = ROWS * NODE_HEIGHT + (ROWS - 1) * VERTICAL_GAP;
    const startX = -totalWidth / 2;
    const startY = -totalHeight / 2;

    const nodePositions: Record<string, { x: number; y: number }> = {};

    organizations.forEach((org, index) => {
      const row = Math.floor(index / COLS);
      const col = index % COLS;
      const x = startX + col * (NODE_WIDTH + HORIZONTAL_GAP);
      const y = startY + row * (NODE_HEIGHT + VERTICAL_GAP);
      nodePositions[org.id] = { x, y };
    });

    return { nodePositions, NODE_WIDTH, NODE_HEIGHT };
  }, [organizations]);
};

const useEdgePositioning = () => {
  return useCallback(
    (
      sourcePos: { x: number; y: number },
      targetPos: { x: number; y: number }
    ) => {
      const dx = targetPos.x - sourcePos.x;
      const dy = targetPos.y - sourcePos.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (absDx > absDy) {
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
    },
    []
  );
};

export default function OrganizationsMap() {
  const { t } = useTranslation();
  const { data, isLoading, error } = useGetOrganizationsMapQuery();

  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [selectedAgreements, setSelectedAgreements] = useState<Agreement[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const getOptimalHandlePositions = useEdgePositioning();

  const filteredOrganizations = useMemo(() => {
    if (!data?.organizations) return [];

    return searchTerm
      ? data.organizations.filter(
          (org) =>
            org.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            org.path.toLowerCase().includes(searchTerm.toLowerCase())
        )
      : data.organizations;
  }, [data?.organizations, searchTerm]);

  const { nodePositions } = useNodePositioning(filteredOrganizations);

  const nodes: Node[] = useMemo(() => {
    return filteredOrganizations.map((org) => ({
      id: org.id,
      type: 'organizationNode',
      position: nodePositions[org.id],
      data: {
        organization: org.name,
        orgData: org,
        onNodeClick: (orgData: Organization) => {
          setSelectedOrg(orgData);
        },
      },
      selected: selectedOrg?.id === org.id,
    }));
  }, [filteredOrganizations, nodePositions, selectedOrg?.id]);

  const edges: Edge[] = useMemo(() => {
    if (!data) return [];

    const orgNameToId = filteredOrganizations.reduce(
      (acc: Record<string, string>, org) => {
        acc[org.name] = org.id;
        return acc;
      },
      {}
    );

    const edgeList: Edge[] = [];

    if (data.agreements.length === 0 && filteredOrganizations.length >= 2) {
      const sourceId = filteredOrganizations[0].id;
      const targetId = filteredOrganizations[1].id;
      const sourcePos = nodePositions[sourceId];
      const targetPos = nodePositions[targetId];

      if (sourcePos && targetPos) {
        const { sourceHandle, targetHandle } = getOptimalHandlePositions(
          sourcePos,
          targetPos
        );

        edgeList.push({
          id: 'sample-edge',
          source: sourceId,
          target: targetId,
          sourceHandle,
          targetHandle,
          type: 'agreementEdge',
          animated: true,
          data: {
            agreements: [
              {
                resource_name: 'Sample Agreement',
                direction: `${filteredOrganizations[0].name} → ${filteredOrganizations[1].name}`,
                status: 'SAMPLE',
              },
            ],
            onEdgeClick: (agreements: Agreement[]) => {
              setSelectedAgreements(agreements);
              setIsDialogOpen(true);
            },
          },
        });
      }
    } else {
      data.agreements.forEach((agreementGroup) => {
        const [sourceOrgName, targetOrgName] = agreementGroup.organization_pair;
        const sourceId = orgNameToId[sourceOrgName];
        const targetId = orgNameToId[targetOrgName];

        if (sourceId && targetId) {
          const sourcePos = nodePositions[sourceId];
          const targetPos = nodePositions[targetId];

          if (sourcePos && targetPos) {
            const { sourceHandle, targetHandle } = getOptimalHandlePositions(
              sourcePos,
              targetPos
            );

            edgeList.push({
              id: `e-${sourceId}-${targetId}`,
              source: sourceId,
              target: targetId,
              sourceHandle,
              targetHandle,
              type: 'agreementEdge',
              animated: false,
              data: {
                agreements: agreementGroup.agreements,
                onEdgeClick: (agreements: Agreement[]) => {
                  setSelectedAgreements(agreements);
                  setIsDialogOpen(true);
                },
              },
            });
          }
        }
      });
    }

    return edgeList;
  }, [data, filteredOrganizations, nodePositions, getOptimalHandlePositions]);

  const nodeTypes = useMemo(() => ({ organizationNode: OrganizationNode }), []);
  const edgeTypes = useMemo(() => ({ agreementEdge: AgreementEdge }), []);

  const handleCloseDialog = useCallback(() => {
    setIsDialogOpen(false);
    setSelectedAgreements([]);
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedOrg(null);
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[450px] bg-gray-50 rounded-lg">
        <div className="text-center">
          <div className="inline-block animate-spin h-8 w-8 border-4 border-gray-300 border-t-blue-600 rounded-full mb-2"></div>
          <p className="text-sm text-gray-600">Loading organizations map...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-[450px] bg-red-50 rounded-lg">
        <div className="text-center">
          <p className="text-red-600 mb-2">Failed to load organizations map</p>
          <button
            className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-100"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="h-[450px] bg-gray-50 rounded-lg" />;
  }

  const {
    organizations = [],
    data_product_count = 0,
    data_contract_count = 0,
  } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-col space-y-3 md:flex-row md:items-center md:justify-between md:space-y-0 mb-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-medium">{t('OrgMap.networkTitle')}</h2>
          <span className="px-2 py-0.5 text-xs bg-gray-100 rounded-full">
            {t('OrgMap.organizationsCount', {
              count: filteredOrganizations.length,
            })}
          </span>
        </div>

        <div className="flex flex-col space-y-2 md:flex-row md:items-center md:gap-2 md:space-y-0">
          <div className="relative">
            <input
              type="text"
              placeholder={t('OrgMap.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-4 py-1 border border-gray-300 rounded-md text-sm w-full md:w-64 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <svg
              className="absolute left-2.5 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
          {selectedOrg && (
            <button
              className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-100 w-full md:w-auto"
              onClick={handleClearSelection}
            >
              Clear Selection
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 lg:gap-1 h-auto lg:h-[500px]">
        <div className="w-full lg:w-[60%] h-[400px] lg:h-full">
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
              <Background variant={BackgroundVariant.Lines} gap={20} size={1} />
            </ReactFlow>
          </div>
        </div>

        <div className="w-full lg:w-[40%] h-auto lg:h-full">
          <Card className="h-full p-4">
            {selectedOrg ? (
              <div className="flex flex-col h-full">
                <div>
                  <p className="text-lg font-medium">
                    {t('OrgMap.organizationName')}
                  </p>
                  <p className="text-sm bg-blue-50 p-2 rounded mt-1 break-words">
                    {selectedOrg.name}
                  </p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">{t('OrgMap.groupPath')}</p>
                  <p className="text-sm bg-green-50 p-2 rounded mt-1 font-mono break-all">
                    {selectedOrg.path}
                  </p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('OrgMap.uniqueIdentifier')}
                  </p>
                  <p className="text-sm bg-purple-50 p-2 rounded mt-1 font-mono break-all">
                    {selectedOrg.id}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div>
                  <p className="text-lg font-medium">
                    {t('menu.dataProducts')}
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {data_product_count}
                  </p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('menu.dataContracts')}
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {data_contract_count}
                  </p>
                </div>
                <div className="my-5">
                  <p className="text-lg font-medium">
                    {t('dataContract.consumers')}
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {organizations.length}
                  </p>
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
