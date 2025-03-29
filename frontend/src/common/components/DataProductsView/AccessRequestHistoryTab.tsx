import {
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
} from '@/modules/data-product/data-product';
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';

interface AccessRequestHistoryItem {
  id: string;
  requester_name: string;
  requester_type: string;
  purpose: string;
  status: string;
  created_at: string;
  access_scope: string;
}

export default function AccessHistoryTable({ dpId }: { dpId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, refetch } = useGetAccessHistoryQuery(dpId);
  const [revokeAccess] = useRevokeAccessMutation();

  const handleRevoke = async (requestId: string) => {
    if (window.confirm(t('dataProductAccessHistory.confirmRevoke'))) {
      await revokeAccess({ dpId, requestId });
      await refetch();
    }
  };

  if (isLoading) return <div>{t('dataProductAccessHistory.loading')}</div>;

  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.requester')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.type')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.purpose')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.status')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.date')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductAccessHistory.actions')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data?.history
            ?.filter(
              (request: { status: string }) => request.status !== 'Pending'
            )
            ?.map((request: AccessRequestHistoryItem) => (
              <TableRow key={request.id}>
                <TableCell className="!py-0 my-0">
                  {request.requester_name}
                </TableCell>
                <TableCell className="!py-0 my-0">
                  {request.requester_type}
                </TableCell>
                <TableCell className="!py-0 my-0">{request.purpose}</TableCell>
                <TableCell className="!py-0 my-0">
                  <Badge
                    color={
                      request.status === 'APPROVED'
                        ? 'green'
                        : request.status === 'DENIED'
                          ? 'red'
                          : request.status === 'REVOKED'
                            ? 'orange'
                            : 'yellow'
                    }
                  >
                    {request.status}
                  </Badge>
                </TableCell>
                <TableCell className="!py-0 my-0">
                  {request.created_at}
                </TableCell>
                <TableCell className="!py-0 my-0 text-xs space-x-1">
                  {request.status === 'APPROVED' && (
                    <Button
                      size="xs"
                      variant="light"
                      color="red"
                      onClick={() => handleRevoke(request.id)}
                    >
                      {t('dataProductAccessHistory.revoke')}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </div>
  );
}
