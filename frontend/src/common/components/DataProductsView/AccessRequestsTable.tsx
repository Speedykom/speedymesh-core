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
import { useState } from 'react';
import { toast } from 'react-toastify';
import { Check, X } from 'lucide-react';
import { motion } from 'framer-motion';

interface DataProductRequestInstance {
  id: string;
  user: {
    first_name: string;
    last_name: string;
    team?: string | null;
  };
  purpose?: string;
  visibility: string;
  created_at?: string;
  requester_team_name?: string;
}

export default function AccessRequestsTable() {
  const { t } = useTranslation();
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const { data, isLoading, error, refetch } = useGetDataProductRequestsQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id, refetchOnMountOrArgChange: true }
  );
  const [updateRequest] = useUpdateAccessRequestMutation();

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

  if (isLoading || !data?.access_requests?.length || error) {
    return null;
  }

  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-gray-800 font-semibold">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-gray-800 font-semibold">
              {t('dataProductsGovernance.teamName')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-gray-800 font-semibold">
              {t('dataProductsGovernance.purpose')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-gray-800 font-semibold">
              {t('dataProductsGovernance.type')}
            </TableHeaderCell>
            <TableHeaderCell></TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data.access_requests.map(
            (e: DataProductRequestInstance, k: number) => (
              <motion.tr
                key={k}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: k * 0.05 }}
                className="hover:bg-gray-50 transition-colors duration-150"
              >
                <TableCell className="!py-0 my-0">
                  {e?.user?.first_name} {e?.user?.last_name}
                </TableCell>
                <TableCell className="!py-0 my-0">
                  {e?.user?.team || '-'}
                </TableCell>
                <TableCell className="!py-2 my-0 max-w-[300px]">
                  <p className="text-sm text-gray-700 whitespace-normal break-words">
                    {e?.purpose || '-'}
                  </p>
                </TableCell>
                <TableCell className="!py-0 my-0">{e?.visibility}</TableCell>
                <TableCell className="text-xs space-x-1">
                  <motion.div
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="inline-block"
                  >
                    <Button
                      className="w-11 h-7 bg-primary hover:bg-primary/90 text-white transition-all duration-200 ease-in-out"
                      size="xs"
                      onClick={() => {
                        if (!e.id) {
                          return;
                        }
                        handleRequestDecision(e.id, 'APPROVED');
                      }}
                      disabled={isUpdating}
                    >
                      <Check className="h-4 w-4" />
                      <span className="sr-only">
                        {t('dataProductsGovernance.approveBtn')}
                      </span>
                    </Button>
                  </motion.div>
                  <motion.div
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="inline-block"
                  >
                    <Button
                      className="w-11 h-7 bg-red-600 hover:bg-red-700 text-white transition-all duration-200 ease-in-out"
                      size="xs"
                      variant="primary"
                      color="red"
                      onClick={() => {
                        if (!e.id) {
                          return;
                        }
                        handleRequestDecision(e.id, 'DENIED');
                      }}
                      disabled={isUpdating}
                    >
                      <X className="h-4 w-4" />
                      <span className="sr-only">
                        {t('dataProductsGovernance.denyBtn')}
                      </span>
                    </Button>
                  </motion.div>
                </TableCell>
              </motion.tr>
            )
          )}
        </TableBody>
      </Table>
    </div>
  );
}
