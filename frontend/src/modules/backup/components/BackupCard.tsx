import React, { useState } from 'react';
import { FaPlay } from 'react-icons/fa';
import { AiOutlineStop } from 'react-icons/ai';
import { TableCell, TableRow } from '@tremor/react';
import { toast } from 'react-toastify';
import { BackupFilesResponse, DagDetails, BackupFile } from '../interface';
import { useGetBackupFilesQuery } from '../backup';
import BackupDialog from '../views/dialog';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Button from '@/common/components/ui/Button';

interface BackupCardProps {
  paginatedBackups: DagDetails[];
  showDisabled: boolean;
  t: (key: string) => string;
  handleRunBackup: (dagId: string, backupDate?: string) => Promise<void>;
  handleToggleBackupStatus: (dagId: string) => Promise<void>;
  handleViewReport: (dagId: string) => void;
}

const BackupCard: React.FC<BackupCardProps> = ({
  paginatedBackups,
  showDisabled,
  t,
  handleRunBackup,
  handleToggleBackupStatus,
}) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState<DagDetails | null>(null);
  const [selectedDates, setSelectedDates] = useState<
    Record<string, string | undefined>
  >({});
  // Fetch all backup files once (must be before any early returns to avoid conditional hook execution)
  const { data, isLoading, isError } = useGetBackupFilesQuery();

  if (!paginatedBackups) return null;

  const handleOpenDialog = (backup: DagDetails) => {
    setSelectedBackup(backup);
    setIsDialogOpen(true);
  };

  const handleSelectChange = (dagId: string, date?: string) => {
    setSelectedDates((prev) => ({ ...prev, [dagId]: date }));
  };

  if (!paginatedBackups) return null;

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
                  <span className="text-2xl text-primary relative top-[3.5px]">
                    •
                  </span>{' '}
                  <span className="!font-medium">
                    {t('backupRestoreDialog.activeStatus')}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-2xl text-red-700 relative top-[3.5px]">
                    •
                  </span>{' '}
                  <span className="!font-medium">
                    {t('backupRestoreDialog.inactiveStatus')}
                  </span>
                </>
              )}
            </TableCell>
            <TableCell>
              {e.latest_dag_run_status === 'success' ? (
                <span className="bg-transparent py-3 text-primary border-primary w-32">
                  {t('backupRestoreDialog.success')}
                </span>
              ) : e.latest_dag_run_status === 'failed' ? (
                <span className="bg-transparent py-3 text-red-700 border-red-700 w-32">
                  {t('backupRestoreDialog.failed')}
                </span>
              ) : (
                <span className="bg-transparent py-3 text-yellow-700 border-yellow-700 w-32">
                  {t('backupRestoreDialog.running')}
                </span>
              )}
            </TableCell>
            <TableCell className="border-[#E4E7EC] border-l-[1px]">
              <div className="flex flex-row gap-x-2">
                {e?.status ? (
                  <>
                    {/* Only show date selector for RESTORE DAGs */}
                    {String(e.dag_id).startsWith('restore_') && (
                      <BackupDateSelector
                        dagId={e.dag_id}
                        t={t}
                        selectedDate={selectedDates[e.dag_id]}
                        onChange={(d) => handleSelectChange(e.dag_id, d)}
                        isLoading={isLoading}
                        isError={isError}
                        data={data}
                      />
                    )}
                    <FaPlay
                      size="40"
                      color="#15803d"
                      className="p-2 rounded-md border-[1.8px] border-green-700 cursor-pointer"
                      onClick={() =>
                        handleRunBackup(
                          e?.dag_id,
                          String(e.dag_id).startsWith('restore_')
                            ? selectedDates[e.dag_id]
                            : undefined
                        )
                      }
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
                    title={t('buttons.enable')}
                    onClick={() => {
                      handleToggleBackupStatus(e?.dag_id);
                      toast.info(
                        t('backupRestoreDialog.progressEnablingBackup'),
                        {
                          position: 'top-right',
                          autoClose: 5000,
                          hideProgressBar: false,
                          closeOnClick: true,
                          pauseOnHover: true,
                          draggable: true,
                        }
                      );
                    }}
                  >
                    <span>{t('buttons.enable')}</span>
                  </Button>
                )}
                <Button
                  variant="neutral"
                  title={t('backupRestoreDialog.viewReport')}
                  onClick={() => handleOpenDialog(e)}
                >
                  {t('backupRestoreDialog.viewReport')}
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
        />
      )}
    </>
  );
};

export default BackupCard;

function BackupDateSelector({
  dagId,
  t,
  selectedDate,
  onChange,
  isLoading,
  isError,
  data,
}: {
  dagId: string;
  t: (k: string) => string;
  selectedDate?: string;
  onChange: (date?: string) => void;
  isLoading: boolean;
  isError: boolean;
  data: BackupFilesResponse | undefined;
}) {
  // Map Airflow DAG IDs to backup-api service keys
  const SERVICE_MAP: Record<string, string> = {
    restore_airflow_db: 'airflow_db',
    restore_keycloak_db: 'keycloak_db',
    restore_backend_db: 'backend_db',
    restore_minio_db: 'minio_db',
    restore_superset_db: 'superset_db',
    restore_clickhouse_db: 'clickhouse_db',
    // In case DAG IDs use backup_* naming in UI, also support those mapping back
    backup_airflow_db: 'airflow_db',
    backup_keycloak_db: 'keycloak_db',
    backup_backend_db: 'backend_db',
    backup_minio_db: 'minio_db',
    backup_superset_db: 'superset_db',
    backup_clickhouse_db: 'clickhouse_db',
  };

  const serviceKey = SERVICE_MAP[dagId] || '';
  const files = serviceKey ? data?.files_by_service?.[serviceKey] || [] : [];

  // "Latest" has to be a real, always-present option (not just a
  // placeholder) so a user who picked a specific date can select their way
  // back to it — a placeholder alone is only shown while nothing is
  // selected, and stops being reachable the moment a date is chosen.
  const LATEST_VALUE = '__latest__';

  return (
    <div className="w-40 mr-2">
      <Dropdown
        options={[
          { value: LATEST_VALUE, label: t('Latest') },
          ...files.map((f: BackupFile) => ({ value: f.date, label: f.date })),
        ]}
        value={selectedDate || LATEST_VALUE}
        onChange={(date) => onChange(date === LATEST_VALUE ? undefined : date)}
        loading={isLoading}
        disabled={isError}
        emptyMessage={t('Latest')}
      />
    </div>
  );
}
