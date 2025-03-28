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

export function AccessHistoryTable({ dpId }: { dpId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, refetch } = useGetAccessHistoryQuery(dpId);
  const [revokeAccess] = useRevokeAccessMutation();

  const handleRevoke = async (requestId: string) => {
    if (window.confirm(t('accessHistory.confirmRevoke'))) {
      await revokeAccess({ dpId, requestId });
      await refetch();
    }
  };

  if (isLoading) return <div>{t('accessHistory.loading')}</div>;

  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.requester')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.type')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.purpose')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.status')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.date')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('accessHistory.actions')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data?.history?.map((request: AccessRequestHistoryItem) => (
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
                    request.status === 'Approved'
                      ? 'green'
                      : request.status === 'Denied'
                        ? 'red'
                        : request.status === 'Revoked'
                          ? 'orange'
                          : 'yellow'
                  }
                >
                  {request.status}
                </Badge>
              </TableCell>
              <TableCell className="!py-0 my-0">{request.created_at}</TableCell>
              <TableCell className="!py-0 my-0 text-xs space-x-1">
                {request.status === 'Approved' && (
                  <Button
                    size="xs"
                    variant="light"
                    color="red"
                    onClick={() => handleRevoke(request.id)}
                  >
                    {t('accessHistory.revoke')}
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
