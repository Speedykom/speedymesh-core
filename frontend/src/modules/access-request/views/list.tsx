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
import { useGetMyAccessRequestsQuery } from '../access-request';
import Link from 'next/link';

interface AccessRequestList {
  id: string;
  requester_name: string;
  resource_name: string;
  access_scope: 'SINGLE_USER' | 'TEAM';
  created_at: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED';
  purpose: string;
}

export default function AccessRequestList() {
  const { t } = useTranslation();
  const { data: requests, isLoading } = useGetMyAccessRequestsQuery();

  if (isLoading) return <div>{t('loading')}</div>;

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <Title>{t('accessRequests.title')}</Title>
      </div>

      <Card>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{t('accessRequests.resource')}</TableHeaderCell>
              <TableHeaderCell>{t('accessRequests.type')}</TableHeaderCell>
              <TableHeaderCell>{t('accessRequests.purpose')}</TableHeaderCell>
              <TableHeaderCell>{t('accessRequests.date')}</TableHeaderCell>
              <TableHeaderCell>{t('accessRequests.status')}</TableHeaderCell>
              <TableHeaderCell>{t('accessRequests.actions')}</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {requests?.map((request: any) => (
              <TableRow key={request.id}>
                <TableCell>
                  <Text>{request.resource_name}</Text>
                </TableCell>
                <TableCell>
                  <Text>
                    {request.access_scope === 'SINGLE_USER'
                      ? t('accessRequests.individual')
                      : t('accessRequests.team')}
                  </Text>
                </TableCell>
                <TableCell>
                  <Text>{request.purpose}</Text>
                </TableCell>
                <TableCell>
                  <Text>
                    {new Date(request.created_at).toLocaleDateString()}
                  </Text>
                </TableCell>
                <TableCell>
                  <Badge
                    color={
                      request.status === 'APPROVED'
                        ? 'green'
                        : request.status === 'DENIED'
                          ? 'red'
                          : 'yellow'
                    }
                  >
                    {t(`accessRequests.status.${request.status.toLowerCase()}`)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/access-requests/${request.id}`}>
                    <Button size="xs" variant="light">
                      {t('accessRequests.view')}
                    </Button>
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
