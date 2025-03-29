import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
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
import {
  useGetMyAccessRequestsQuery,
  useCancelAccessRequestMutation,
} from '../access-request';

export default function AccessRequestList() {
  const { t } = useTranslation();
  const { data: requests, isLoading, refetch } = useGetMyAccessRequestsQuery();
  const [cancelRequest] = useCancelAccessRequestMutation();
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [requestToCancel, setRequestToCancel] = useState<string | null>(null);

  const handleCancelClick = (requestId: string) => {
    setRequestToCancel(requestId);
    setShowCancelModal(true);
  };

  const confirmCancel = async () => {
    if (requestToCancel) {
      try {
        await cancelRequest(requestToCancel).unwrap();
        await refetch();
      } finally {
        setShowCancelModal(false);
        setRequestToCancel(null);
      }
    }
  };

  if (isLoading) return <div>{t('loading')}</div>;

  return (
    <div className="p-6">
      <Title className="mb-6">{t('accessRequests.title')}</Title>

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
                  {request.can_cancel && (
                    <Button
                      size="xs"
                      variant="primary"
                      color="red"
                      onClick={() => handleCancelClick(request.id)}
                    >
                      {t('accessRequests.cancel')}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {/* Cancel Confirmation Modal */}
      <Transition show={showCancelModal} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-10 overflow-y-auto"
          onClose={() => setShowCancelModal(false)}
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
                  {t('accessRequests.cancelConfirmation.title')}
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    {t('accessRequests.cancelConfirmation.message')}
                  </p>
                </div>
                <div className="mt-4 flex space-x-3">
                  <Button variant="primary" color="red" onClick={confirmCancel}>
                    {t('accessRequests.cancelConfirmation.confirmButton')}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setShowCancelModal(false)}
                  >
                    {t('accessRequests.cancelConfirmation.cancelButton')}
                  </Button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
}
