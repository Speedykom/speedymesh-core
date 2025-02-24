import React, { useState } from 'react';
import { FaPlay } from 'react-icons/fa';
import { AiOutlineStop } from 'react-icons/ai';
import { Button, TableCell, TableRow } from '@tremor/react';
import { toast } from 'react-toastify';
import { DagDetails } from '../interface';
import BackupDialog from '../views/dialog';

interface BackupCardProps {
  paginatedBackups: DagDetails[];
  showDisabled: boolean;
  t: (key: string) => string;
  handleRunBackup: (dagId: string) => void;
  handleToggleBackupStatus: (dagId: string) => void;
  handleViewReport: (dagId: string) => void;
}

const BackupCard: React.FC<BackupCardProps> = ({
  paginatedBackups,
  showDisabled,
  t,
  handleRunBackup,
  handleToggleBackupStatus,
  handleViewReport,
}) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState<DagDetails | null>(null);

  if (!paginatedBackups) return null;

  const handleOpenDialog = (backup: DagDetails) => {
    setSelectedBackup(backup);
    setIsDialogOpen(true);
  };

  return (
    <>
      {paginatedBackups
        .filter((e) => (showDisabled ? !e.status : e.status))
        .map((e, k) => (
          <TableRow key={k} className="border-[1px] border-[#E4E7EC]">
            <TableCell className="text-black">{e?.name || e?.dag_id}</TableCell>
            {/* Schedule Interval */}
            <TableCell>
              {e?.schedule_interval === '@once'
                ? t('schedule_intervals.once')
                : e?.schedule_interval === '@hourly'
                  ? t('schedule_intervals.hourly')
                  : e?.schedule_interval === '@daily'
                    ? t('schedule_intervals.daily')
                    : e?.schedule_interval === '@weekly'
                      ? t('schedule_intervals.weekly')
                      : e?.schedule_interval === '@monthly'
                        ? t('schedule_intervals.monthly')
                        : e?.schedule_interval === '@yearly'
                          ? t('schedule_intervals.yearly')
                          : t('schedule_intervals.default')}
            </TableCell>
            <TableCell className="my-auto">
              {e?.status ? (
                <>
                  <span className="text-2xl text-green-700 relative top-[3.5px]">
                    •
                  </span>{' '}
                  <span className="!font-medium">
                    {t('backupDialog.activeStatus')}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-2xl text-red-700 relative top-[3.5px]">
                    •
                  </span>{' '}
                  <span className="!font-medium">
                    {t('backupDialog.inactiveStatus')}
                  </span>
                </>
              )}
            </TableCell>
            <TableCell>
              {e.latest_dag_run_status === 'success' ? (
                <span className="bg-transparent py-3 text-green-700 border-green-700 w-32">
                  {t('backupDialog.success')}
                </span>
              ) : e.latest_dag_run_status === 'failed' ? (
                <span className="bg-transparent py-3 text-red-700 border-red-700 w-32">
                  {t('backupDialog.failed')}
                </span>
              ) : (
                <span className="bg-transparent py-3 text-yellow-700 border-yellow-700 w-32">
                  {t('backupDialog.running')}
                </span>
              )}
            </TableCell>
            <TableCell className="border-[#E4E7EC] border-l-[1px]">
              <div className="flex flex-row gap-x-2">
                {e?.status ? (
                  <>
                    <FaPlay
                      size="40"
                      color="#15803d"
                      className="p-2 rounded-md border-[1.8px] border-green-700 cursor-pointer"
                      onClick={() => handleRunBackup(e?.dag_id)}
                    />
                    <AiOutlineStop
                      size="40"
                      color="#b91c1c"
                      className="p-2 rounded-md border-[1.8px] border-red-700 cursor-pointer"
                      onClick={() => handleToggleBackupStatus(e?.dag_id)}
                    />
                  </>
                ) : (
                  <Button
                    title={t('backupDialog.enableBackup')}
                    onClick={() => {
                      handleToggleBackupStatus(e?.dag_id);
                      toast.info(t('backupDialog.progressEnablingBackup'), {
                        position: 'top-right',
                        autoClose: 5000,
                        hideProgressBar: false,
                        closeOnClick: true,
                        pauseOnHover: true,
                        draggable: true,
                      });
                    }}
                  >
                    <span>{t('backupDialog.enableBackup')}</span>
                  </Button>
                )}
                <Button
                  title={t('backupDialog.viewReport')}
                  onClick={() => handleOpenDialog(e)}
                  className="bg-blue-500 text-white hover:bg-blue-700"
                >
                  {t('backupDialog.viewReport')}
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      {selectedBackup && (
        <BackupDialog
          isOpen={isDialogOpen}
          setIsOpen={setIsDialogOpen}
          backupData={selectedBackup}
          handleRunBackup={handleRunBackup}
          handleToggleBackupStatus={handleToggleBackupStatus}
          handleViewReport={handleViewReport}
        />
      )}
    </>
  );
};

export default BackupCard;
