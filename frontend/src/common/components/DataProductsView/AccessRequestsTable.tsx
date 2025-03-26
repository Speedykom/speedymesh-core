import {
  useGetDataProductRequestsQuery,
  useUpdateAccessRequestMutation,
} from '@/modules/data-product/data-product';
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

interface DataProductRequestInstance {
  id: string;
  user: {
    first_name: string;
    last_name: string;
    team?: string | null;
  };
  visibility: string;
}

interface AccessRequestsTableProps {
  setUserForbidden: (forbidden: boolean) => void;
}

export default function AccessRequestsTable({
  setUserForbidden,
}: AccessRequestsTableProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const { data, isLoading, error, refetch } = useGetDataProductRequestsQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id }
  );
  const [updateRequest] = useUpdateAccessRequestMutation();

  useEffect(() => {
    if (error?.status === 401 || error?.status === 403) {
      setUserForbidden(true);
    }
  }, [error, setUserForbidden]);

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED'
  ) => {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      await updateRequest({
        request_id: requestId,
        request_decision: decision,
        user_language: localStorage.getItem('language') || 'EN',
      }).unwrap();
      await refetch();
      toast.success(
        t(`dataProductsGovernance.${decision.toLowerCase()}Success`)
      );
    } catch (error) {
      toast.error(t('dataProductsGovernance.updateError'));
    } finally {
      setIsUpdating(false);
    }
  };

  if (
    isLoading ||
    error?.status === 401 ||
    error?.status === 403 ||
    !data?.access_requests?.length
  ) {
    return null;
  }

  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.teamName')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.type')}
            </TableHeaderCell>
            <TableHeaderCell></TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          {data.access_requests.map(
            (e: DataProductRequestInstance, k: number) => (
              <TableRow key={k}>
                <TableCell className="!py-0 my-0">
                  {e?.user?.first_name} {e?.user?.last_name}
                </TableCell>
                <TableCell className="!py-0 my-0">
                  {e?.user?.team ? e.user.team : 'N/A'}
                </TableCell>
                <TableCell className="!py-0 my-0">{e?.visibility}</TableCell>
                <TableCell className="text-xs space-x-1">
                  <Button
                    className="w-11 h-7 bg-[#3B82F6]"
                    size="xs"
                    onClick={() => {
                      if (!e.id) {
                        console.error('Missing request ID');
                        return;
                      }
                      handleRequestDecision(e.id, 'APPROVED');
                    }}
                    disabled={isUpdating}
                  >
                    <span className="!text-[9px]">
                      {t('dataProductsGovernance.approveBtn')}
                    </span>
                  </Button>
                  <Button
                    className="w-11 h-7"
                    size="xs"
                    variant="primary"
                    color="red"
                    onClick={() => {
                      if (!e.id) {
                        console.error('Missing request ID');
                        return;
                      }
                      handleRequestDecision(e.id, 'DENIED');
                    }}
                    disabled={isUpdating}
                  >
                    <span className="!text-[9px]">
                      {t('dataProductsGovernance.denyBtn')}
                    </span>
                  </Button>
                </TableCell>
              </TableRow>
            )
          )}
        </TableBody>
      </Table>
    </div>
  );
}
