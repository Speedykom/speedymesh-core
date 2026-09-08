import type { Meta, StoryObj } from '@storybook/nextjs';
import { Inbox, Search } from 'lucide-react';
import { EmptyState } from './EmptyState';
import Button from './Button';

const meta = {
  title: 'UI/EmptyState',
  component: EmptyState,
  parameters: { layout: 'centered' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['card', 'flat'],
      table: {
        type: { summary: "'card' | 'flat'" },
        defaultValue: { summary: 'card' },
      },
    },
    icon: {
      control: false,
      table: { type: { summary: 'ComponentType<{ className?: string }>' } },
    },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    icon: Inbox,
    title: 'No data products yet',
    description: 'Create your first data product to get started.',
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Card: Story = {
  render: (args) => (
    <div className="w-[720px] max-w-full">
      <EmptyState {...args} />
    </div>
  ),
};

export const Flat: Story = {
  args: {
    variant: 'flat',
    icon: Search,
    title: 'No results',
    description: 'Try a different search term.',
  },
};

export const WithCTA: Story = {
  render: (args) => (
    <div className="w-[720px] max-w-full">
      <EmptyState {...args}>
        <Button>Create data product</Button>
      </EmptyState>
    </div>
  ),
};
