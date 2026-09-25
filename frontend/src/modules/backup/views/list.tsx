import React, { useState } from 'react';
import {
  Card,
  Table,
  TableBody,
  TableHead,
  TableHeaderCell,
  Switch,
} from '@tremor/react';
import { PageLoader } from '@/common/components/ui/PageLoader';
import {
  useGetBackupsQuery,
  useCreateDagRunMutation,
  useToggleBackupStatusMutation,
} from '../backup';
import { useTranslation } from 'react-i18next';
import BackupCard from '../components/BackupCard';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useErrorFlash } from '@/common/hooks/use-error-flash';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Pagination from '@/common/components/ui/Pagination';

export default function BackupList() {
  const { t } = useTranslation();

  const [searchInput, setSearchInput] = useState<string>('');
  const { data, isLoading, isSuccess } = useGetBackupsQuery(searchInput);
  const [restoreStarted, setRestoreStarted] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();

  const [currentPageEnabled, setCurrentPageEnabled] = useState(1);
  const [currentPageDisabled, setCurrentPageDisabled] = useState(1);
  const defaultPageSize = 5;
  const [showDisabled, setShowDisabled] = useState(false);
  const toggleShowDisabled = () => {
    setShowDisabled(!showDisabled);
    setCurrentPageEnabled(1);
    setCurrentPageDisabled(1);
  };

  const setCurrentPage = (page: number) => {
    if (showDisabled) {
      setCurrentPageDisabled(page);
    } else {
      setCurrentPageEnabled(page);
    }
  };

  const enabledBackups = data?.dags?.filter((dag) => dag.status === true);
  const disabledBackups = data?.dags?.filter((dag) => dag.status === false);
  const backupsToShow = showDisabled ? disabledBackups : enabledBackups;
  const backupsToShowLength = backupsToShow?.length || 0;
  const currentPage = showDisabled ? currentPageDisabled : currentPageEnabled;
  const startIndex = (currentPage - 1) * defaultPageSize;
  const endIndex = currentPage * defaultPageSize;
  const paginatedBackups = backupsToShow?.slice(startIndex, endIndex);

  const [createDagRun] = useCreateDagRunMutation();
  const [toggleBackupStatus] = useToggleBackupStatusMutation();

  const handleRunBackup = async (dagId: string, backupDate?: string) => {
    try {
      await createDagRun({ dag_id: dagId, backup_date: backupDate }).unwrap();
      setRestoreStarted(true);
    } catch (e: any) {
      const msg = e?.data?.message || e?.error || '';
      setRunError(
        msg ? `${t('backups.restoreError')}: ${msg}` : t('backups.restoreError')
      );
      triggerFlash();
    }
  };

  const handleToggleBackupStatus = async (dagId: string) => {
    await toggleBackupStatus(dagId);
  };

  const handleViewReport = () => {
    // Report viewing is handled internally by BackupCard via its own dialog
  };

  return (
    <div>
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('backups.backupRestoreList')}</h2>
          <p className="my-2 text-gray-600">
            {t('backups.viewAndManageBackups')}
          </p>
        </div>
      </div>
      {runError && (
        <div className="mt-3">
          <InlineAlert
            key={flashKey}
            variant="error"
            message={runError}
            onDismiss={() => setRunError(null)}
            className={flashClassName}
          />
        </div>
      )}
      <div className="mt-3">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder={t('backups.searchForBackups')}
        />
      </div>
      <div className="mt-3 flex justify-end items-center">
        <label htmlFor="switch" className="mr-2 text-gray-600">
          {t('backups.ShowDisabledBackups')}
        </label>
        <Switch
          id="switch"
          name="switch"
          checked={showDisabled}
          onChange={toggleShowDisabled}
        />
      </div>
      <div className="mt-5">
        {isLoading ? (
          <div className="flex h-96 bg-white shadow-md border rounded-md items-center justify-center">
            <PageLoader />
          </div>
        ) : (
          isSuccess && (
            <Card className="p-0 rounded-md">
              <Table className="rounded-md">
                <TableHead className="bg-[#F9FAFB] border-[1px] border-[#E4E7EC]">
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupRestoreDialog.name')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupRestoreDialog.schedule')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupRestoreDialog.status')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupRestoreDialog.lastRunStatus')}
                  </TableHeaderCell>
                  <TableHeaderCell className="w-1/4 border-[#E4E7EC] border-l-[1px] text-[#475467]">
                    {t('backupRestoreDialog.actions')}
                  </TableHeaderCell>
                </TableHead>
                <TableBody>
                  <BackupCard
                    paginatedBackups={paginatedBackups || []}
                    showDisabled={showDisabled}
                    t={t}
                    handleRunBackup={handleRunBackup}
                    handleToggleBackupStatus={handleToggleBackupStatus}
                    handleViewReport={handleViewReport}
                  />
                </TableBody>
              </Table>
              <div className="py-1">
                <Pagination
                  currentPage={currentPage}
                  totalItems={backupsToShowLength}
                  pageSize={defaultPageSize}
                  onPageChange={setCurrentPage}
                  variant="simple"
                />
              </div>
            </Card>
          )
        )}
      </div>
      {restoreStarted && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('backups.restoreStartedTitle')}
          message={t('backups.restoreStartedMessage')}
          confirmLabel={t('buttons.close')}
          onClose={() => setRestoreStarted(false)}
        />
      )}
    </div>
  );
}
