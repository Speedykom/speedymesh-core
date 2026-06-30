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
import { motion } from 'framer-motion';
import { Users } from 'lucide-react';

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
  const { data, isLoading, refetch } = useGetAccessHistoryQuery(dpId, {
    refetchOnMountOrArgChange: true,
  });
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

  if (isLoading)
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[463px] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  const historyItems = (data?.history ?? []).filter(
    (request: { status: string }) => request.status !== 'PENDING'
  );

  if (historyItems.length === 0) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
        <div className="flex flex-col items-center text-center w-[437px] px-4">
          <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
            <Users className="w-12 h-12 text-teal-600" />
          </div>
          <h3
            className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
            style={{ letterSpacing: '-0.6px' }}
          >
            {t('dataProductAccessHistory.emptyTitle') || 'No Access Requests'}
          </h3>
          <p className="text-[15px] text-[#6b7280] leading-6">
            {t('dataProductAccessHistory.emptyDesc') ||
              'No access requests have been made for this data product yet. Approved and denied requests will appear here.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <Card className="mt-6 p-6 shadow-md rounded-lg">
      <Title className="mb-6 text-2xl font-bold text-gray-900">
        {t('dataProductAccessHistory.title')}
      </Title>
      <div className="overflow-x-auto">
        <Table className="min-w-full divide-y divide-gray-200">
          <TableHead className="bg-gray-50">
            <TableRow>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.requester')}
              </TableHeaderCell>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.type')}
              </TableHeaderCell>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.purpose')}
              </TableHeaderCell>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.status')}
              </TableHeaderCell>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.date')}
              </TableHeaderCell>
              <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                {t('dataProductAccessHistory.actions')}
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="bg-white divide-y divide-gray-200">
            {historyItems.map((request: AccessRequestHistoryItem, index: number) => (
                <motion.tr
                  key={request.id}
                  className="hover:bg-gray-50 transition-colors duration-150"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: index * 0.05 }}
                >
                  <TableCell className="px-6 py-4 whitespace-nowrap">
                    <Text className="text-sm text-gray-900">
                      {request.requester_name}
                    </Text>
                  </TableCell>
                  <TableCell className="px-6 py-4 whitespace-nowrap">
                    <Text className="text-sm text-gray-900">
                      {request.requester_type}
                    </Text>
                  </TableCell>
                  <TableCell className="px-6 py-4 whitespace-nowrap">
                    <Text className="text-sm text-gray-900">
                      {request.purpose}
                    </Text>
                  </TableCell>
                  <TableCell className="px-6 py-4 whitespace-nowrap">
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
                      className="px-2 py-1 rounded-full text-xs font-semibold"
                    >
                      {request.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-6 py-4 whitespace-nowrap">
                    <Text className="text-sm text-gray-900">
                      {request.created_at}
                    </Text>
                  </TableCell>
                  <TableCell className="px-6 py-4 whitespace-nowrap">
                    {request.status === 'APPROVED' ? (
                      <Button
                        size="xs"
                        variant="primary"
                        color="red"
                        onClick={() => handleRevokeClick(request.id)}
                        className="bg-red-600 hover:bg-red-700 text-white transition-all duration-200 ease-in-out"
                      >
                        {t('dataProductAccessHistory.revoke')}
                      </Button>
                    ) : (
                      <span className="text-gray-400 text-sm">—</span>
                    )}
                  </TableCell>
                </motion.tr>
              ))}
          </TableBody>
        </Table>
      </div>

      {/* Revoke Confirmation Modal */}
      <Transition show={showRevokeConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-[10000] overflow-y-auto"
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
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="relative z-10 inline-block w-full max-w-md p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-2xl"
              >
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
                  <Button
                    variant="primary"
                    color="red"
                    onClick={confirmRevoke}
                    className="bg-red-600 hover:bg-red-700 text-white transition-all duration-200 ease-in-out"
                  >
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.confirmButton'
                    )}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setShowRevokeConfirmation(false)}
                    className="bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
                  >
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.cancelButton'
                    )}
                  </Button>
                </div>
              </motion.div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </Card>
  );
}
