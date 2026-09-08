import type { Meta, StoryObj } from '@storybook/nextjs';
import { Inbox } from 'lucide-react';
import EntityTable, { type Column, type EntityTableProps } from './EntityTable';
import { EmptyState } from './EmptyState';
import { InlineLoader } from './PageLoader';

type Row = {
  id: string;
  name: string;
  owner: string;
  status: 'active' | 'inactive';
  updated: string;
};

const rows: Row[] = [
  {
    id: '1',
    name: 'orders-events',
    owner: 'jane.doe',
    status: 'active',
    updated: 'Jul 28, 2026',
  },
  {
    id: '2',
    name: 'customer-profiles',
    owner: 'sam.lee',
    status: 'active',
    updated: 'Jul 21, 2026',
  },
  {
    id: '3',
    name: 'billing-exports',
    owner: 'kim.novak',
    status: 'inactive',
    updated: 'Jun 30, 2026',
  },
];

const columns: Column<Row>[] = [
  {
    key: 'name',
    header: 'Name',
    widthClass: 'w-[30%]',
    mobilePrimary: true,
    render: (row) => (
      <span className="font-medium text-gray-800 text-sm">{row.name}</span>
    ),
  },
  {
    key: 'owner',
    header: 'Owner',
    widthClass: 'w-[25%]',
    render: (row) => (
      <span className="text-[13px] text-gray-600">{row.owner}</span>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    widthClass: 'w-[20%]',
    render: (row) => (
      <span
        className={`text-[11px] font-semibold rounded-full px-2.5 py-0.5 capitalize ${
          row.status === 'active'
            ? 'bg-green-100 text-green-800'
            : 'bg-gray-100 text-gray-600'
        }`}
      >
        {row.status}
      </span>
    ),
  },
  {
    key: 'updated',
    header: 'Last updated',
    widthClass: 'w-[25%]',
    render: (row) => (
      <span className="text-[13px] text-gray-600">{row.updated}</span>
    ),
  },
];

const meta = {
  title: 'UI/EntityTable',
  component: EntityTable,
  argTypes: {
    columns: { control: false, table: { type: { summary: 'Column<T>[]' } } },
    rows: { control: false, table: { type: { summary: 'T[]' } } },
    rowKey: {
      control: false,
      table: { type: { summary: '(row: T) => string' } },
    },
    emptyState: { control: false, table: { type: { summary: 'ReactNode' } } },
    loadingState: { control: false, table: { type: { summary: 'ReactNode' } } },
    footer: { control: false, table: { type: { summary: 'ReactNode' } } },
    minWidthClass: {
      table: {
        type: { summary: 'string' },
        defaultValue: { summary: 'min-w-[820px]' },
      },
    },
  },
  args: {
    columns,
    rows,
    rowKey: (row) => row.id,
    minWidthClass: 'min-w-[640px]',
  },
} satisfies Meta<EntityTableProps<Row>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = {
  args: {
    isLoading: true,
    loadingState: (
      <div className="p-6">
        <InlineLoader label="Loading rows…" />
      </div>
    ),
  },
};

export const Empty: Story = {
  args: {
    rows: [],
    emptyState: (
      <EmptyState
        icon={Inbox}
        title="No entries found"
        description="Adjust your filters or create a new entry."
        variant="flat"
      />
    ),
  },
};

export const Bare: Story = {
  args: { bare: true },
  render: (args) => (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <p className="text-sm font-medium text-gray-800 mb-3">
        Caller-owned card
      </p>
      <EntityTable<Row> {...(args as EntityTableProps<Row>)} />
    </div>
  ),
};

export const WithFooter: Story = {
  args: {
    footer: (
      <div className="px-5 py-3 border-t border-gray-100 text-[13px] text-gray-500">
        Showing 1–3 of 3 results
      </div>
    ),
  },
};
