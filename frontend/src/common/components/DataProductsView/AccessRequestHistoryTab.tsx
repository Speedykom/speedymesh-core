import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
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
  const [showRevokeConfirmation, setShowRevokeConfirmation] = useState(false);
  const [requestToRevoke, setRequestToRevoke] = useState<string | null>(null);

  const handleRevokeClick = (requestId: string) => {
    setRequestToRevoke(requestId);
    setShowRevokeConfirmation(true);
  };

  const confirmRevoke = async () => {
    if (requestToRevoke) {
      await revokeAccess({ dpId, requestId: requestToRevoke });
      await refetch();
      setShowRevokeConfirmation(false);
      setRequestToRevoke(null);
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
                        onClick={() => handleRevokeClick(request.id)}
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

      {/* Revoke Confirmation Modal */}
      <Transition show={showRevokeConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-10 overflow-y-auto"
          onClose={() => setShowRevokeConfirmation(false)}
        >
          <div className="min-h-screen px-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black opacity-30" />
            </Transition.Child>

            <span
              className="inline-block h-screen align-middle"
              aria-hidden="true"
            >
              &#8203;
            </span>
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div className="inline-block w-full max-w-md p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-2xl">
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900"
                >
                  {t('dataProductAccessHistory.revokeConfirmation.title')}
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    {t('dataProductAccessHistory.revokeConfirmation.message')}
                  </p>
                </div>
                <div className="mt-4 flex space-x-3">
                  <Button variant="primary" color="red" onClick={confirmRevoke}>
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.confirmButton'
                    )}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setShowRevokeConfirmation(false)}
                  >
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.cancelButton'
                    )}
                  </Button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </Card>
  );
}
