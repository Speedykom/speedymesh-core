import React, { useState } from 'react';
import {
  Button,
  Card,
  Table,
  TableBody,
  TableHead,
  TableHeaderCell,
  Switch,
} from '@tremor/react';
import { Loader } from '@/common/components/Loader';
import {
  useGetBackupsQuery,
  useCreateDagRunMutation,
  useToggleBackupStatusMutation,
} from '../backup';
import { DagDetailsResponse } from '../interface';
import { useTranslation } from 'react-i18next';
import BackupCard from '../components/BackupCard';

export default function BackupList() {
  const { t } = useTranslation();

  const [searchInput, setSearchInput] = useState<string>('');
  const { data, isLoading, isSuccess } = useGetBackupsQuery(searchInput);

  const [currentPageEnabled, setCurrentPageEnabled] = useState(1);
  const [currentPageDisabled, setCurrentPageDisabled] = useState(1);
  const defaultPageSize = 5;
  const [showDisabled, setShowDisabled] = useState(false);
  const toggleShowDisabled = () => {
    setShowDisabled(!showDisabled);
    setCurrentPageEnabled(1);
    setCurrentPageDisabled(1);
  };

  const enabledBackups = data?.dags?.filter((dag) => dag.status === true);
  const disabledBackups = data?.dags?.filter((dag) => dag.status === false);
  const backupsToShow = showDisabled ? disabledBackups : enabledBackups;
  const backupsToShowLength = backupsToShow?.length || 0;
  const totalPages = Math.ceil(backupsToShowLength / defaultPageSize);
  const currentPage = showDisabled ? currentPageDisabled : currentPageEnabled;
  const startIndex = (currentPage - 1) * defaultPageSize;
  const endIndex = currentPage * defaultPageSize;
  const paginatedBackups = backupsToShow?.slice(startIndex, endIndex);

  const renderPagination = (backupList: DagDetailsResponse) => {
    if (!defaultPageSize || !backupList || backupList?.dags?.length === 0)
      return null;

    const startItem = Math.min(startIndex + 1, backupsToShowLength);
    const endItem = Math.min(endIndex, backupsToShowLength);

    return (
      <div className="flex justify-end items-center mt-4">
        <div className="mr-4">
          {t('showing')} {startItem} – {endItem} {t('of')} {backupsToShowLength}
        </div>
        <div className="flex">
          <Button
            className="bg-prim hover:bg-green-900 border-0 text-white font-bold py-2 px-4 focus:outline-none focus:shadow-outline cursor-pointer mr-2"
            size="xs"
            disabled={backupsToShowLength === 0 || currentPage === 1}
            onClick={() => {
              if (showDisabled) {
                setCurrentPageDisabled(currentPageDisabled - 1);
              } else {
                setCurrentPageEnabled(currentPageEnabled - 1);
              }
            }}
          >
            &larr; {t('prev')}
          </Button>
          <Button
            className="bg-prim hover:bg-green-900 border-0 text-white font-bold py-2 px-4 focus:outline-none focus:shadow-outline cursor-pointer"
            size="xs"
            disabled={backupsToShowLength === 0 || currentPage === totalPages}
            onClick={() => {
              if (showDisabled) {
                setCurrentPageDisabled(currentPageDisabled + 1);
              } else {
                setCurrentPageEnabled(currentPageEnabled + 1);
              }
            }}
          >
            {t('next')} &rarr;
          </Button>
        </div>
      </div>
    );
  };

  const [runBackupById] = useCreateDagRunMutation();
  const [toggleBackupStatus] = useToggleBackupStatusMutation();

  const handleRunBackup = async (dagId: string) => {
    await runBackupById(dagId);
  };

  const handleToggleBackupStatus = async (dagId: string) => {
    await toggleBackupStatus(dagId);
  };

  const handleViewReport = (dagId: string) => {
    handleViewReport(dagId);
  };

  return (
    <div>
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('backupList')}</h2>
          <p className="my-2 text-gray-600">{t('viewAndManageBackups')}</p>
        </div>
      </div>
      <input
        type="text"
        placeholder={t('searchForBackups')}
        className="w-full border border-gray-300 rounded-md p-2 mt-3"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <div className="mt-3 flex justify-end items-center">
        <label htmlFor="switch" className="mr-2 text-gray-600">
          {t('ShowDisabledBackups')}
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
            <div className="w-16 h-16">
              <Loader />
            </div>
          </div>
        ) : (
          isSuccess && (
            <Card className="p-0 rounded-md">
              <Table className="rounded-md">
                <TableHead className="bg-[#F9FAFB] border-[1px] border-[#E4E7EC]">
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupDialog.backupName')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupDialog.schedule')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupDialog.backupStatus')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-[#475467]">
                    {t('backupDialog.lastRunStatus')}
                  </TableHeaderCell>
                  <TableHeaderCell className="w-1/4 border-[#E4E7EC] border-l-[1px] text-[#475467]">
                    {t('backupDialog.actions')}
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
              <div className="py-1">{renderPagination(data)}</div>
            </Card>
          )
        )}
      </div>
    </div>
  );
}
