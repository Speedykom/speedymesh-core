import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Badge,
  Card,
} from '@tremor/react';
import { GiAerialSignal } from 'react-icons/gi';
import { LuArrowDownRight, LuArrowUp } from 'react-icons/lu';
import { Status } from '@/common/components/ui/Status';
import { useTranslation } from 'react-i18next';
import {
  useGetProcessHistoryByIdQuery,
  useGetProcessHistoryTasksbyIdQuery,
  useToggleProcessStatusMutation,
  useRunProcessByIdMutation,
  useGetProcessQuery,
} from '@/modules/process/process';
import { DagDetails } from '@/modules/process/interface';
import { useState, useEffect } from 'react';
import TaskLogModal from '@/modules/process/components/TaskLogModal';
import RunFailureNotice from '@/modules/process/components/RunFailureNotice';
import Button from '@/common/components/ui/Button';

const formatDate = (dateString?: string) => {
  if (!dateString) return 'Pending Execution';

  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'Pending Execution';

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

interface ExecutionSummaryProps {
  processId: DagDetails['dag_id'];
}
export default function ExecutionSummary({ processId }: ExecutionSummaryProps) {
  const { t } = useTranslation();

  const { data: processData, refetch: refetchProcess } = useGetProcessQuery(
    processId || ''
  );

  const processStatus = processData?.dags?.[0]?.status || false;

  const { data: dagRunsData, refetch: refetchDagRuns } =
    useGetProcessHistoryByIdQuery({ dag_id: processId });
  const latestDagRunId = dagRunsData?.dag_runs?.[0]?.dag_run_id || null;

  const { data: taskData, refetch: refetchTasks } =
    useGetProcessHistoryTasksbyIdQuery({
      dag_id: processId || '',
      dag_run_id: latestDagRunId || '',
    });

  const allTasks = taskData?.tasks || [];
  const sortedTasks = [...allTasks].sort((a, b) => {
    // if both have start dates, sort by time
    if (a.start_date && b.start_date) {
      return (
        new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
      );
    }
    // if only one has a start date, it comes first
    if (a.start_date) return -1;
    if (b.start_date) return 1;

    // otherwise keep original order
    return 0;
  });

  const [toggleProcessStatus] = useToggleProcessStatusMutation();
  const [runProcessById, { isLoading: isRunning }] =
    useRunProcessByIdMutation();
  const [isProcessEnabled, setIsProcessEnabled] = useState(processStatus);
  const [runError, setRunError] = useState<string | null>(null);
  const [runSuccess, setRunSuccess] = useState(false);

  useEffect(() => {
    if (processData?.dags?.[0]?.status !== undefined) {
      setIsProcessEnabled(processData.dags[0].status);
    }
  }, [processData]);

  const handleToggleProcessStatus = async () => {
    const response = await toggleProcessStatus(processId);

    if ('data' in response) {
      setIsProcessEnabled(!isProcessEnabled);
      refetchTasks();
      refetchDagRuns();
      refetchProcess();
    }
  };

  const handleRunProcess = async () => {
    setRunError(null);
    setRunSuccess(false);
    const response = await runProcessById(processId);
    if ('error' in response) {
      const errData = (response.error as any)?.data;
      setRunError(
        errData?.status ||
          errData?.detail ||
          'Failed to trigger execution. Check that a pipeline is configured for this data product.'
      );
    } else {
      setRunSuccess(true);
      setTimeout(() => setRunSuccess(false), 4000);
      refetchTasks();
      refetchDagRuns();
    }
  };

  const [selectedTask, setSelectedTask] = useState<{
    dag_id: string;
    dag_run_id: string;
    task_id: string;
  } | null>(null);

  const handleLogClick = (task_id: string) => {
    setSelectedTask({
      dag_id: processId,
      dag_run_id: latestDagRunId!,
      task_id,
    });
  };

  const closeModal = () => {
    setSelectedTask(null);
  };

  // The latest run's first failed task, whose log may say why.
  const failedTask = sortedTasks.find((task) => task.state === 'failed');

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">
          {t('dataProductExecution.executionSummary')}
        </h1>
      </div>

      <div className="flex flex-grow">
        <div className="w-2/3">
          {latestDagRunId && failedTask && (
            <div className="mb-3">
              <RunFailureNotice
                dag_id={processId}
                dag_run_id={latestDagRunId}
                task_id={failedTask.task_id}
                onShowLog={() => handleLogClick(failedTask.task_id)}
              />
            </div>
          )}
          {!latestDagRunId ? (
            <div className="flex items-center justify-center h-40 text-gray-500">
              {t('dataProductExecution.noExecutionData') ||
                'No executions yet. Run the process to see results here.'}
            </div>
          ) : (
            <Table className="text-sm">
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="text-center py-2">
                    {t('dataProductExecution.executionDate')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-center py-2">
                    {t('dataProductExecution.task')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-center py-2">
                    {t('dataProductExecution.taskOrder')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-center py-2">
                    {t('dataProductExecution.status')}
                  </TableHeaderCell>
                  <TableHeaderCell className="text-center py-2">
                    {t('dataProductExecution.log')}
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedTasks.map((task, index) => {
                  const taskStatus =
                    task.state === 'success' ? 'success' : 'failed';
                  const statusIcon =
                    taskStatus === 'success' ? (
                      <LuArrowUp className="inline-block align-middle" />
                    ) : (
                      <LuArrowDownRight className="inline-block align-middle" />
                    );
                  const statusText = task.state === 'success' ? 'OK' : 'NOK';
                  return (
                    <TableRow key={task.task_id}>
                      <TableCell className="text-center py-2">
                        {formatDate(task.start_date)}
                      </TableCell>
                      <TableCell className="text-center py-2">
                        {task.task_id || 'N/A'}
                      </TableCell>
                      <TableCell className="text-center py-2">
                        <Badge className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset bg-blue-50 text-blue-900 ring-blue-500/30">
                          <GiAerialSignal className="inline-block align-middle mr-2" />
                          <span className="align-middle">
                            {`${index + 1} /
                        ${allTasks.length}`}
                          </span>
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center py-2">
                        <Status
                          status={taskStatus}
                          label={statusText}
                          icon={statusIcon}
                          className="min-w-[70px]"
                        />
                      </TableCell>
                      <TableCell className="text-center py-2">
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => handleLogClick(task.task_id)}
                        >
                          {t('dataProductExecution.log')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="mx-4 border-l-2 h-auto" />

        <div className="w-1/3 flex flex-col">
          <Card className="p-4 flex-grow">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold">
                {t('dataProductExecution.executionSummary')}
              </h2>
            </div>
            <p className="mb-4">{t('dataProductExecution.controlProcess')}</p>

            {runError && (
              <div className="mb-3 p-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
                {runError}
              </div>
            )}
            {runSuccess && (
              <div className="mb-3 p-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                {t('dataProductExecution.runSuccess') ||
                  'Execution triggered successfully.'}
              </div>
            )}

            {isProcessEnabled ? (
              <Button
                variant="neutral"
                className="w-full"
                onClick={handleToggleProcessStatus}
              >
                {t('buttons.enable')}
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  className="mb-2 w-full"
                  onClick={handleRunProcess}
                  disabled={isRunning}
                >
                  {isRunning
                    ? t('dataProductExecution.running') || 'Running...'
                    : t('dataProductExecution.run')}
                </Button>
                <Button
                  variant="neutral"
                  className="w-full"
                  onClick={handleToggleProcessStatus}
                >
                  {t('buttons.disable')}
                </Button>
              </>
            )}
          </Card>
        </div>
      </div>
      {selectedTask && (
        <TaskLogModal
          dag_id={selectedTask.dag_id}
          dag_run_id={selectedTask.dag_run_id}
          task_id={selectedTask.task_id}
          isOpen={!!selectedTask}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
