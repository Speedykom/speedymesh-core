import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from '@/components/Table';
import { Badge } from '@/components/Badge';
import { Button } from '@tremor/react';

export default function ExecutionSummary() {
  const data: Array<{
    id: number;
    executionDate: string;
    task: string;
    taskOrder: number;
    status: string;
    log: string;
  }> = [
    {
      id: 1,
      executionDate: '2024-09-01',
      task: 'Data Extraction',
      taskOrder: 1,
      status: 'ok',
      log: 'View Log',
    },
    {
      id: 2,
      executionDate: '2024-09-02',
      task: 'Data Transformation',
      taskOrder: 2,
      status: 'nok',
      log: 'View Log',
    },
    {
      id: 3,
      executionDate: '2024-09-03',
      task: 'Data Loading',
      taskOrder: 3,
      status: 'ok',
      log: 'View Log',
    },
    {
      id: 4,
      executionDate: '2024-09-04',
      task: 'Report Generation',
      taskOrder: 4,
      status: 'nok',
      log: 'View Log',
    },
  ];

  return (
    <TableRoot>
      <Table>
        <TableCaption>Execution Summary</TableCaption>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Execution Date</TableHeaderCell>
            <TableHeaderCell>Task</TableHeaderCell>
            <TableHeaderCell>Task Order</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell>Log</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data.map((item) => (
            <TableRow key={item.id}>
              <TableCell>{item.executionDate}</TableCell>
              <TableCell>{item.task}</TableCell>
              <TableCell>
                <Badge variant="neutral">{item.taskOrder}</Badge>
              </TableCell>
              <TableCell>
                <Badge variant={item.status === 'ok' ? 'success' : 'error'}>
                  {item.status.toUpperCase()}
                </Badge>
              </TableCell>
              <TableCell>
                <Button size="xs" variant="secondary">
                  {item.log}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFoot>
          <TableRow>
            <TableHeaderCell colSpan={5} scope="row" className="text-right">
              Total Tasks: {data.length}
            </TableHeaderCell>
          </TableRow>
        </TableFoot>
      </Table>
    </TableRoot>
  );
}
