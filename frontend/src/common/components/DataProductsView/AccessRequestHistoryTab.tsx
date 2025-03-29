import {
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
} from '@/modules/data-product/data-product';
import { Badge, Button, Card, Flex, Grid, Text, Title } from '@tremor/react';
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

      <Grid numItems={1} numItemsSm={2} numItemsLg={3} className="gap-4">
        {data?.history
          ?.filter(
            (request: { status: string }) => request.status !== 'PENDING'
          )
          ?.map((request: AccessRequestHistoryItem) => (
            <Card key={request.id} className="p-4">
              <Flex
                justifyContent="between"
                alignItems="center"
                className="mb-3"
              >
                <Text className="font-medium">{request.requester_name}</Text>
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
              </Flex>

              <Flex className="mt-4">
                <Text className="w-1/3 text-sm text-slate-500">
                  {t('dataProductAccessHistory.type')}:
                </Text>
                <Text className="w-2/3">{request.requester_type}</Text>
              </Flex>

              <Flex className="mt-2">
                <Text className="w-1/3 text-sm text-slate-500">
                  {t('dataProductAccessHistory.purpose')}:
                </Text>
                <Text className="w-2/3">{request.purpose}</Text>
              </Flex>

              <Flex className="mt-2">
                <Text className="w-1/3 text-sm text-slate-500">
                  {t('dataProductAccessHistory.date')}:
                </Text>
                <Text className="w-2/3">{request.created_at}</Text>
              </Flex>

              {request.status === 'APPROVED' && (
                <Flex justifyContent="end" className="mt-4">
                  <Button
                    size="xs"
                    variant="primary"
                    color="red"
                    onClick={() => handleRevoke(request.id)}
                    className="px-4 py-1"
                  >
                    {t('dataProductAccessHistory.revoke')}
                  </Button>
                </Flex>
              )}
            </Card>
          ))}
      </Grid>
    </Card>
  );
}
