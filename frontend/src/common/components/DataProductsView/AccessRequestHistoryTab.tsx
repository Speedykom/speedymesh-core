import {
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
} from '@/modules/data-product/data-product';
import {
  Badge,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Text,
  Title,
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
    <Card className="mt-6">
      <Title className="mb-4">{t('dataProductAccessHistory.title')}</Title>
      <div className="overflow-x-auto">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.requester')}
              </TableHeaderCell>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.type')}
              </TableHeaderCell>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.purpose')}
              </TableHeaderCell>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.status')}
              </TableHeaderCell>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.date')}
              </TableHeaderCell>
              <TableHeaderCell className="font-semibold">
                {t('dataProductAccessHistory.actions')}
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data?.history
              ?.filter(
                (request: { status: string }) => request.status !== 'PENDING'
              )
              ?.map((request: AccessRequestHistoryItem) => (
                <TableRow key={request.id}>
                  <TableCell>
                    <Text>{request.requester_name}</Text>
                  </TableCell>
                  <TableCell>
                    <Text>{request.requester_type}</Text>
                  </TableCell>
                  <TableCell>
                    <Text>{request.purpose}</Text>
                  </TableCell>
                  <TableCell>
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
                  <TableCell>
                    <Text>{request.created_at}</Text>
                  </TableCell>
                  <TableCell>
                    {request.status === 'APPROVED' && (
                      <Button
                        size="xs"
                        variant="primary"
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
    </Card>
  );
}
