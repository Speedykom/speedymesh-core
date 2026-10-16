import type { Meta, StoryObj } from '@storybook/nextjs';
import { RefreshCw } from 'lucide-react';
import { Status } from './Status';

const meta = {
  title: 'UI/Status',
  component: Status,
  parameters: { layout: 'centered' },
  argTypes: {
    status: {
      control: 'select',
      options: [
        'active',
        'pending',
        'approved',
        'denied',
        'running',
        'failed',
        'suspended',
        'verified',
        'draft',
        'changes_requested',
        'rejected',
        'refused',
      ],
      table: { type: { summary: 'string | null | undefined' } },
    },
    display: {
      control: 'select',
      options: ['badge', 'dot'],
      table: {
        type: { summary: "'badge' | 'dot'" },
        defaultValue: { summary: 'badge' },
      },
    },
    label: { control: 'text' },
    icon: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    status: 'active',
    label: 'Active',
  },
} satisfies Meta<typeof Status>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const BadgeVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Status status="active" label="Active" />
      <Status status="pending" label="Pending" />
      <Status status="denied" label="Denied" />
      <Status status="draft" label="Draft" />
      <Status status="suspended" label="Suspended" />
      <Status status="verified" label="Verified" />
    </div>
  ),
};

export const DotDisplay: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Status display="dot" status="active" label="Active" />
      <Status display="dot" status="pending" label="Pending" />
      <Status display="dot" status="denied" label="Denied" />
      <Status display="dot" status="draft" label="Draft" />
    </div>
  ),
};

export const CustomIcon: Story = {
  render: () => (
    <Status
      status="running"
      label="Syncing"
      icon={<RefreshCw className="h-3 w-3 flex-shrink-0" />}
    />
  ),
};

export const NoStatusYet: Story = {
  name: 'No status yet (loading skeleton)',
  args: {
    status: null,
    label: undefined,
  },
};

export const UnknownStatusFallback: Story = {
  name: 'Unrecognized status (falls back to neutral)',
  args: {
    status: 'archived',
    label: 'Archived',
  },
};
