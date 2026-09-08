import { useListRequestsQuery } from '@/modules/admin/admin';
import { useUpdateAccessRequestMutation } from '@/modules/data-product/data-product';
import { AccessRequest } from '@/modules/admin/interface';
import {
  Table,
  Badge,
  TableHead,
  TableHeaderCell,
  Card,
  TableRow,
  TableCell,
  TableBody,
  Button,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import React, { useState, useEffect } from 'react';
import Pagination, { DEFAULT_PAGE_SIZE } from '../ui/Pagination';

export default function RequestList() {
  const { t } = useTranslation();
  const { data, refetch } = useListRequestsQuery();
  const [updateRequest] = useUpdateAccessRequestMutation();
  const [decisionResult, setDecisionResult] = useState<
    'APPROVED' | 'DENIED' | null
  >(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const requests = data?.access_requests ?? [];
  const startIdx = (currentPage - 1) * DEFAULT_PAGE_SIZE;
  const pagedRequests = requests.slice(startIdx, startIdx + DEFAULT_PAGE_SIZE);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(requests.length / DEFAULT_PAGE_SIZE));
    if (currentPage > maxPage) setCurrentPage(maxPage);
  }, [requests.length, currentPage]);

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED'
  ) => {
    // Guard against overlapping approve/deny calls racing on the shared
    // decisionResult state — one resolving after the other would silently
    // overwrite it before the first confirmation is ever seen.
    if (processingId) return;
    setProcessingId(requestId);
    try {
      await updateRequest({
        request_id: requestId,
        request_decision: decision,
        user_language: localStorage.getItem('language') || 'EN',
      }).unwrap();
      refetch();
      setDecisionResult(decision);
    } catch (error) {
      toast.error(t('requestList.updateError'));
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-row gap-x-2 justify-end my-3">
        <button className="text-primary font-medium underline">
          {t('requestList.addAdmin')}
        </button>
        <button className="text-primary font-medium underline">
          {t('requestList.exportCSVBtn')}
        </button>
      </div>
      <Card className="px-0 py-6">
        <div className="flex gap-x-2 px-4">
          <h1 className="font-semibold text-xl text-accent">
            {t('requestList.header')}
          </h1>
          <Badge className="font-normal bg-[#F9F5FF] border-[#E4E7EC] border-[1px] text-[#6941C6] ">
            {requests.length} {t('requestList.users')}
          </Badge>
        </div>
        <Table className="mt-5">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell className="pr-44 md:pr-96">
                <div className="flex flex-row gap-x-2 items-center">
                  <input className="h-4 w-4" type="checkbox" />
                  <div className="text-accent">
                    {t('requestList.nameHeader')}
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.teamHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.resourceHeader')}
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedRequests.map((item: AccessRequest) => (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="flex flex-row gap-x-2 items-center">
                    <input className="h-4 w-4" type="checkbox" />
                    <div className="flex flex-row gap-x-2 items-center">
                      <div>
                        <div className="text-accent font-medium">
                          {item?.user?.first_name} {item?.user?.last_name}
                        </div>
                        <div className="text-gray-500">
                          @{item.user.username}
                        </div>
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-accent">
                  {item?.user?.team}
                </TableCell>
                <TableCell className="text-accent">
                  {item?.data_product}
                </TableCell>
                <TableCell className="space-x-1">
                  <Button
                    className="px-2 py-1 bg-[#C1FFE2] border-[1px] border-secondary text-secondary hover:bg-[#C1FFE2] hover:text-secondary"
                    disabled={processingId !== null}
                    onClick={() => handleRequestDecision(item.id, 'APPROVED')}
                  >
                    {t('requestList.approveBtn')}
                  </Button>
                  <Button
                    className="px-2 py-1 bg-[#ffecee] border-[1px] border-[#E70013] hover:border-[#E70013] text-[#E70013] hover:bg-[#ffecee] hover:text-[#E70013]"
                    disabled={processingId !== null}
                    onClick={() => handleRequestDecision(item.id, 'DENIED')}
                  >
                    {t('requestList.denyBtn')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="px-4 mt-2">
          <Pagination
            currentPage={currentPage}
            totalItems={requests.length}
            pageSize={DEFAULT_PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </div>
      </Card>
      {decisionResult && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`requestList.${decisionResult.toLowerCase()}SuccessTitle`)}
          message={t(`requestList.${decisionResult.toLowerCase()}Success`)}
          confirmLabel={t('buttons.close')}
          onClose={() => setDecisionResult(null)}
        />
      )}
    </div>
  );
}
