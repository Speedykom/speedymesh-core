import { useGetDataProductRequestsQuery } from '@/modules/data-product/data-product';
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
import { useEffect } from 'react';

interface DataProductRequestInstance {
  user: {
    first_name: string;
    last_name: string;
    team: string;
  };
  visibility: string;
}

interface AccessRequestsTableProps {
  setUserForbidden: (forbidden: boolean) => void;
}
export default function AccessRequestsTable({
  setUserForbidden,
}: AccessRequestsTableProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading, error } = useGetDataProductRequestsQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id }
  );

  useEffect(() => {
    if (error?.status === 401 || error?.status === 403) {
      setUserForbidden(true);
    }
  }, [error, setUserForbidden]);

  if (
    isLoading ||
    error?.status === 401 ||
    error?.status === 403 ||
    !data?.access_requests?.length
  ) {
    return null;
  }
  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.teamName')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.type')}
            </TableHeaderCell>
            <TableHeaderCell></TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          {data.access_requests.map(
            (e: DataProductRequestInstance, k: number) => (
              <TableRow key={k}>
                <TableCell className="!py-0 my-0">
                  {e?.user?.first_name} {e?.user?.last_name}
                </TableCell>
                <TableCell className="!py-0 my-0">{e?.user?.team}</TableCell>
                <TableCell className="!py-0 my-0">{e?.visibility}</TableCell>
                <TableCell className="text-xs space-x-1">
                  <Button className="w-11 h-7 bg-[#3B82F6]" size="xs">
                    <span className="!text-[9px]">Approve</span>
                  </Button>
                  <Button
                    className="w-11 h-7"
                    size="xs"
                    variant="primary"
                    color="red"
                  >
                    <span className="!text-[9px]">Deny</span>
                  </Button>
                </TableCell>
              </TableRow>
            )
          )}
        </TableBody>
      </Table>
    </div>
  );
}
