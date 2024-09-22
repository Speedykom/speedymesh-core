import { useEffect, useState } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Badge,
  Button,
  Card,
} from '@tremor/react';
import { GiAerialSignal } from 'react-icons/gi';
import { LuArrowDownRight, LuArrowUp } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';
import {
  useGetProcessHistoryByIdQuery,
  useGetProcessHistoryTasksbyIdQuery,
} from '@/modules/process/process';
import { DagRunTask } from '@/modules/process/interface';

export default function ExecutionSummary() {
  const { t } = useTranslation();
  const { data: dagRunsData } = useGetProcessHistoryByIdQuery('new1');
  const [allTasks, setAllTasks] = useState<DagRunTask[]>([]);

  useEffect(() => {
    const fetchAllTasks = async () => {
      if (dagRunsData) {
        const tasks: DagRunTask[] = [];

        const promises = dagRunsData.dag_runs.map(async (dagRun) => {
          const { data: taskData } = useGetProcessHistoryTasksbyIdQuery({
            dag_id: 'new1',
            dag_run_id: dagRun.dag_run_id,
          });

          return taskData;
        });

        const results = await Promise.all(promises);

        results.forEach((taskData) => {
          if (taskData?.tasks) {
            tasks.push(...taskData.tasks);
          }
        });

        setAllTasks(tasks);
      }
    };

    fetchAllTasks();
  }, [dagRunsData]);

  allTasks.sort(
    (a, b) =>
      new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
  );
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">
          {t('dataProductExecution.executionSummary')}
        </h1>
      </div>

      <div className="flex flex-grow">
        <div className="w-2/3">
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
              {allTasks.map((task, index) => {
                let badgeColor =
                  task.state === 'ok'
                    ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/30'
                    : 'bg-red-50 text-red-900 ring-red-600/20';
                let icon =
                  task.state === 'ok' ? <LuArrowUp /> : <LuArrowDownRight />;

                return (
                  <TableRow key={task.task_id}>
                    <TableCell className="text-center py-2">
                      {new Date(task.start_date).toLocaleDateString() || 'N/A'}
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
                      <Badge
                        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset ${badgeColor}`}
                      >
                        {icon}
                        <span className="ml-1 align-middle">
                          {task.state.toUpperCase()}
                        </span>
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center py-2">
                      <Button size="xs" variant="primary">
                        {t('dataProductExecution.viewLog')}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
            <Button size="md" variant="primary" className="mb-2 w-full">
              {t('dataProductExecution.enable')}
            </Button>
            <Button
              size="md"
              variant="secondary"
              className="w-full hover:bg-secondary-50 focus:outline-none focus:ring-0 active:bg-secondary-50"
            >
              {t('dataProductExecution.disable')}
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
