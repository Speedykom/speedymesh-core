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

export default function ExecutionSummary() {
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
    <div className="flex">
      <div className="w-3/4">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell className="text-center">
                Execution Date
              </TableHeaderCell>
              <TableHeaderCell className="text-center">Task</TableHeaderCell>
              <TableHeaderCell className="text-center">
                Task Order
              </TableHeaderCell>
              <TableHeaderCell className="text-center">Status</TableHeaderCell>
              <TableHeaderCell className="text-center">Log</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="text-center">
                  {item.executionDate}
                </TableCell>
                <TableCell className="text-center">{item.task}</TableCell>
                <TableCell className="text-center">
                  <Badge className="flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset bg-blue-50 text-blue-900 ring-blue-500/30">
                    <GiAerialSignal className="inline-block align-middle" />{' '}
                    <span className="align-middle">{item.taskOrder}</span>
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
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
                        <span className="ml-1">
                          {item.status.toUpperCase()}
                        </span>{' '}
                      </>
                    ) : (
                      <>
                        <LuArrowDownRight className="inline-block align-middle" />
                        <span className="ml-1">
                          {item.status.toUpperCase()}
                        </span>{' '}
                      </>
                    )}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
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

      <div className="w-1/4">
        <Card className="p-4">
          <h3 className="text-xl font-semibold mb-4">Actions</h3>
          <p className="mb-4">Control the execution process:</p>
          <Button size="md" variant="primary" className="mb-2 w-full">
            Enable
          </Button>
          <Button size="md" variant="secondary" className="w-full">
            Disable
          </Button>
        </Card>
      </div>
    </div>
  );
}
