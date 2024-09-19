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

export default function ExecutionSummary() {
  const { t } = useTranslation();

  const data: Array<{
    id: number;
    executionDate: string;
    task: string;
    taskOrder: string;
    status: string;
    log: string;
  }> = [
    {
      id: 1,
      executionDate: '2024-09-01',
      task: 'Data Extraction',
      taskOrder: '1 / 4',
      status: 'ok',
      log: 'View Log',
    },
    {
      id: 2,
      executionDate: '2024-09-02',
      task: 'Data Transformation',
      taskOrder: '2 / 4',
      status: 'nok',
      log: 'View Log',
    },
    {
      id: 3,
      executionDate: '2024-09-03',
      task: 'Data Loading',
      taskOrder: '3 / 4',
      status: 'ok',
      log: 'View Log',
    },
    {
      id: 4,
      executionDate: '2024-09-04',
      task: 'Report Generation',
      taskOrder: '4 / 4',
      status: 'nok',
      log: 'View Log',
    },
  ];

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
              {data.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="text-center py-2">
                    {item.executionDate}
                  </TableCell>
                  <TableCell className="text-center py-2">
                    {item.task}
                  </TableCell>
                  <TableCell className="text-center py-2">
                    <Badge className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset bg-blue-50 text-blue-900 ring-blue-500/30">
                      <GiAerialSignal className="inline-block align-middle mr-2" />
                      <span className="align-middle">{item.taskOrder}</span>
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center py-2">
                    <Badge
                      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset ${
                        item.status === 'ok'
                          ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/30'
                          : 'bg-red-50 text-red-900 ring-red-600/20'
                      }`}
                    >
                      {item.status === 'ok' ? (
                        <>
                          <LuArrowUp className="inline-block align-middle" />
                          <span className="ml-1 align-middle">
                            {item.status.toUpperCase()}
                          </span>
                        </>
                      ) : (
                        <>
                          <LuArrowDownRight className="inline-block align-middle" />
                          <span className="ml-1 align-middle">
                            {item.status.toUpperCase()}
                          </span>
                        </>
                      )}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center py-2">
                    <Button size="xs" variant="primary">
                      {item.log}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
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
