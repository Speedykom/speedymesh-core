'use client';

import { useGetOrganizationsMapQuery } from '@/modules/admin/admin';
import { EmptyState } from '@/common/components/ui/EmptyState';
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
import {
  Building2,
  Database,
  FileText,
  Link2,
  Search,
  X,
  ArrowUpRight,
} from 'lucide-react';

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

  const orgAgreementCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!data?.agreements) return counts;
    data.agreements.forEach((ag) => {
      ag.organization_pair.forEach((orgName: string) => {
        const org = filteredOrganizations.find((o) => o.name === orgName);
        if (org) counts[org.id] = (counts[org.id] || 0) + ag.count;
      });
    });
    return counts;
  }, [data?.agreements, filteredOrganizations]);

  const selectedOrgAgreements = useMemo(() => {
    if (!selectedOrg || !data?.agreements) return [];
    return data.agreements.filter((ag) =>
      ag.organization_pair.includes(selectedOrg.name)
    );
  }, [selectedOrg, data?.agreements]);

  const totalAgreements = useMemo(
    () => data?.agreements?.reduce((sum, ag) => sum + ag.count, 0) ?? 0,
    [data?.agreements]
  );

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
        agreementCount: orgAgreementCounts[org.id] ?? 0,
      },
      selected: selectedOrg?.id === org.id,
    }));
  }, [
    filteredOrganizations,
    nodePositions,
    selectedOrg?.id,
    orgAgreementCounts,
  ]);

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
            isSample: true,
            agreements: [
              {
                resource_name: t('OrgMap.sampleAgreementName'),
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
      <div className="flex flex-col items-center justify-center h-[500px] bg-[#f9fafb] rounded-[14px] gap-3">
        <div className="inline-block animate-spin h-8 w-8 border-4 border-[#56a09a]/20 border-t-[#56a09a] rounded-full" />
        <p className="text-[14px] text-[#6b7280]">{t('OrgMap.loadingMap')}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] bg-red-50 rounded-[14px] gap-3">
        <div className="w-12 h-12 rounded-[12px] bg-red-100 flex items-center justify-center">
          <span className="text-red-500 text-xl font-bold">!</span>
        </div>
        <p className="text-[14px] text-red-600">{t('OrgMap.loadingError')}</p>
        <button
          className="flex items-center gap-2 h-[40px] px-5 border border-[#e5e7eb] bg-white text-[14px] text-[#374151] rounded-[10px] hover:bg-[#f9fafb] transition-colors"
          onClick={() => window.location.reload()}
        >
          {t('OrgMap.retry')}
        </button>
      </div>
    );
  }

  const {
    organizations = [],
    data_product_count = 0,
    data_contract_count = 0,
  } = data ?? {};

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[16px] font-medium text-[#111827]">
            {t('OrgMap.networkTitle')}
          </h2>
          <span className="px-2 py-0.5 text-[12px] bg-[#eff6f5] text-[#56a09a] rounded-full font-semibold">
            {t('OrgMap.organizationsCount', {
              count: filteredOrganizations.length,
            })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[16px] h-[16px] text-[#9ca3af] pointer-events-none" />
            <input
              type="text"
              placeholder={t('OrgMap.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-8 h-[40px] border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#111827] placeholder-[#9ca3af] bg-white outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors w-52"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9ca3af] hover:text-[#6b7280]"
              >
                <X className="w-[14px] h-[14px]" />
              </button>
            )}
          </div>
          {selectedOrg && (
            <button
              className="flex items-center gap-1.5 h-[40px] px-4 border border-[#e5e7eb] bg-white text-[14px] text-[#374151] rounded-[10px] hover:bg-[#f9fafb] transition-colors"
              onClick={handleClearSelection}
            >
              <X className="w-[14px] h-[14px]" /> {t('OrgMap.clearSelection')}
            </button>
          )}
        </div>
      </div>

      {/* Canvas + Side panel */}
      <div className="flex flex-col lg:flex-row gap-3 h-auto lg:h-[520px]">
        {/* ReactFlow canvas */}
        <div className="w-full lg:w-[65%] h-[420px] lg:h-full rounded-[14px] border border-[#e5e7eb] overflow-hidden">
          {filteredOrganizations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full bg-white">
              <EmptyState
                variant="flat"
                icon={Building2}
                title={
                  searchTerm
                    ? t('OrgMap.noResults')
                    : t('OrgMap.noOrganizations')
                }
                description={
                  searchTerm
                    ? t('OrgMap.noResultsDescription')
                    : t('OrgMap.noOrganizationsDescription')
                }
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="mt-4 flex items-center gap-2 h-[46px] px-6 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors"
                >
                  {t('OrgMap.clearSearch')}
                </button>
              )}
            </div>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              fitView
              minZoom={0.1}
              maxZoom={2}
              panOnDrag
              nodesDraggable={false}
              proOptions={{ hideAttribution: true }}
            >
              <Controls showZoom showFitView showInteractive={false} />
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1}
                color="#e5e7eb"
              />
            </ReactFlow>
          )}
        </div>

        {/* Side panel */}
        <div className="w-full lg:w-[35%] h-auto lg:h-full rounded-[14px] border border-[#e5e7eb] bg-white flex flex-col overflow-hidden">
          {selectedOrg ? (
            /* Selected org detail */
            <div className="flex flex-col h-full">
              <div className="px-4 pt-4 pb-3 border-b border-[#e5e7eb]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-[10px] bg-[#56a09a] flex items-center justify-center flex-shrink-0">
                    <span className="text-white font-bold text-base">
                      {selectedOrg.name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#111827] truncate">
                      {selectedOrg.name}
                    </p>
                    <p className="text-[11px] text-[#9ca3af] font-mono truncate">
                      {selectedOrg.path}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div>
                  <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                    {t('OrgMap.agreementsSection', {
                      count: selectedOrgAgreements.reduce(
                        (s, ag) => s + ag.count,
                        0
                      ),
                    })}
                  </p>
                  {selectedOrgAgreements.length === 0 ? (
                    <p className="text-[13px] text-[#9ca3af] italic">
                      {t('OrgMap.noAgreementsYet')}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedOrgAgreements.map((ag, i) => {
                        const partner = ag.organization_pair.find(
                          (n: string) => n !== selectedOrg.name
                        );
                        return (
                          <div
                            key={i}
                            className="flex items-center justify-between px-3 py-2 bg-[#eff6f5] rounded-[8px]"
                          >
                            <span className="text-[13px] font-medium text-[#374151] truncate">
                              {partner}
                            </span>
                            <span className="text-[11px] bg-[#56a09a] text-white px-2 py-0.5 rounded-full font-semibold ml-2 flex-shrink-0">
                              {ag.count}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-1">
                    {t('OrgMap.uniqueIdentifier')}
                  </p>
                  <p className="text-[11px] text-[#6b7280] font-mono bg-[#f9fafb] rounded-[8px] p-2 break-all border border-[#e5e7eb]">
                    {selectedOrg.id}
                  </p>
                </div>
              </div>
              <div className="p-3 border-t border-[#e5e7eb]">
                <a
                  href={`/organizations/${selectedOrg.id}`}
                  className="flex items-center justify-center gap-1.5 w-full h-[40px] rounded-[10px] border border-[#56a09a] text-[#56a09a] text-[14px] font-medium hover:bg-[#eff6f5] transition-colors"
                >
                  {t('OrgMap.viewOrganization')} <ArrowUpRight size={14} />
                </a>
              </div>
            </div>
          ) : (
            /* Stats */
            <div className="flex flex-col h-full p-4">
              <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-3">
                {t('OrgMap.overview')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    icon: Building2,
                    label: t('dataContract.consumers'),
                    value: organizations.length,
                    iconCls: 'text-[#56a09a] bg-[#eff6f5]',
                  },
                  {
                    icon: Link2,
                    label: t('OrgMap.agreements'),
                    value: totalAgreements,
                    iconCls: 'text-[#56a09a] bg-[#eff6f5]',
                  },
                  {
                    icon: Database,
                    label: t('menu.dataProducts'),
                    value: data_product_count,
                    iconCls: 'text-blue-600 bg-blue-50',
                  },
                  {
                    icon: FileText,
                    label: t('menu.dataContracts'),
                    value: data_contract_count,
                    iconCls: 'text-purple-600 bg-purple-50',
                  },
                ].map(({ icon: Icon, label, value, iconCls }) => (
                  <div
                    key={label}
                    className="rounded-[12px] border border-[#e5e7eb] bg-[#f9fafb] p-3"
                  >
                    <div
                      className={`w-8 h-8 rounded-[8px] flex items-center justify-center mb-2 ${iconCls}`}
                    >
                      <Icon size={15} />
                    </div>
                    <p className="text-[20px] font-normal text-[#111827] leading-none">
                      {value}
                    </p>
                    <p className="text-[11px] text-[#6b7280] mt-1 leading-tight">
                      {label}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-auto pt-4">
                <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                  {t('OrgMap.legend')}
                </p>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-0.5 bg-[#56a09a] rounded-full" />
                    <span className="text-[13px] text-[#6b7280]">
                      {t('OrgMap.activeAgreement')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-px border-t-2 border-dashed border-[#a8c8c5]" />
                    <span className="text-[13px] text-[#6b7280]">
                      {t('OrgMap.previewAgreement')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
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
