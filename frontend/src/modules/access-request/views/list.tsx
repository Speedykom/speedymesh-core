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
import { AccessRequest } from '../interface';
import {
  useGetMyAccessRequestsQuery,
  useCancelAccessRequestMutation,
} from '../access-request';

export default function AccessRequestList() {
  const { t } = useTranslation();
  const {
    data: responseData,
    isLoading,
    error,
    refetch,
  } = useGetMyAccessRequestsQuery();

  const requests: AccessRequest[] = responseData?.requests || [];

  const [cancelRequest] = useCancelAccessRequestMutation();
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [requestToCancel, setRequestToCancel] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING' | 'APPROVED' | 'DENIED'
  >('ALL');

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

  const filteredRequests = requests.filter((request) => {
    if (statusFilter === 'ALL') return true;
    return request.status === statusFilter;
  });

  if (isLoading) {
    return (
      <div className="p-6">
        <Title className="mb-6">{t('myAccessRequests.title')}</Title>
        <Card>
          <Text>{t('myAccessRequests.loading')}</Text>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <Title className="mb-6">{t('myAccessRequests.title')}</Title>
        <Card>
          <Text color="red">{t('myAccessRequests.error')}</Text>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6">
      <Title className="mb-6">{t('myAccessRequests.title')}</Title>

      <div className="flex mb-4 space-x-2">
        <Button
          variant={statusFilter === 'ALL' ? 'primary' : 'secondary'}
          onClick={() => setStatusFilter('ALL')}
        >
          {t('myAccessRequests.filters.all')}
        </Button>
        <Button
          variant={statusFilter === 'PENDING' ? 'primary' : 'secondary'}
          onClick={() => setStatusFilter('PENDING')}
        >
          {t('myAccessRequests.filters.pending')}
        </Button>
        <Button
          variant={statusFilter === 'APPROVED' ? 'primary' : 'secondary'}
          onClick={() => setStatusFilter('APPROVED')}
        >
          {t('myAccessRequests.filters.approved')}
        </Button>
        <Button
          variant={statusFilter === 'DENIED' ? 'primary' : 'secondary'}
          onClick={() => setStatusFilter('DENIED')}
        >
          {t('myAccessRequests.filters.denied')}
        </Button>
      </div>

      <Card>
        {filteredRequests.length === 0 ? (
          <Text>{t('myAccessRequests.noRequests')}</Text>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>
                  {t('myAccessRequests.resource')}
                </TableHeaderCell>
                <TableHeaderCell>{t('myAccessRequests.type')}</TableHeaderCell>
                <TableHeaderCell>
                  {t('myAccessRequests.purpose')}
                </TableHeaderCell>
                <TableHeaderCell>{t('myAccessRequests.date')}</TableHeaderCell>
                <TableHeaderCell>
                  {t('myAccessRequests.status')}
                </TableHeaderCell>
                <TableHeaderCell>
                  {t('myAccessRequests.actions')}
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRequests.map((request) => (
                <TableRow key={request.id}>
                  <TableCell>
                    <Text>{request.resource.name}</Text>
                  </TableCell>
                  <TableCell>
                    <Text>
                      {request.access_scope === 'SINGLE_USER'
                        ? t('myAccessRequests.individual')
                        : t('myAccessRequests.team')}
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
                      {t(
                        `myAccessRequests.status.${request.status.toLowerCase()}`
                      )}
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
                        {t('myAccessRequests.cancel')}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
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
                  {t('myAccessRequests.cancelConfirmation.title')}
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    {t('myAccessRequests.cancelConfirmation.message')}
                  </p>
                </div>
                <div className="mt-4 flex space-x-3">
                  <Button variant="primary" color="red" onClick={confirmCancel}>
                    {t('myAccessRequests.cancelConfirmation.confirmButton')}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setShowCancelModal(false)}
                  >
                    {t('myAccessRequests.cancelConfirmation.cancelButton')}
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
