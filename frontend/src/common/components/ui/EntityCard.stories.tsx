import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import { GitMerge, Play } from 'lucide-react';
import EntityCard from './EntityCard';
import { Status } from './Status';

const metadata = [
  { label: 'Owner', value: 'jane.doe' },
  { label: 'Version', value: '1.4.0' },
  { label: 'Updated', value: 'Jul 28, 2026' },
];

const meta = {
  title: 'UI/EntityCard',
  component: EntityCard,
  parameters: { layout: 'centered' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['grid', 'list'],
      table: {
        type: { summary: "'grid' | 'list'" },
        defaultValue: { summary: 'grid' },
      },
    },
    hero: { control: false, table: { type: { summary: 'ReactNode' } } },
    titleBadges: { control: false, table: { type: { summary: 'ReactNode' } } },
    headerAction: { control: false, table: { type: { summary: 'ReactNode' } } },
    status: { control: false, table: { type: { summary: 'ReactNode' } } },
    metadata: {
      control: false,
      table: { type: { summary: '{ label, value }[]' } },
    },
    primaryAction: {
      control: false,
      table: { type: { summary: '{ label, icon?, onClick }' } },
    },
    secondaryAction: {
      control: false,
      table: { type: { summary: 'ReactNode' } },
    },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    title: 'orders-events',
    metadata,
    status: <Status status="active" />,
  },
} satisfies Meta<typeof EntityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Grid: Story = {
  render: (args) => (
    <div className="w-[340px]">
      <EntityCard
        {...args}
        primaryAction={{
          label: 'Open',
          icon: <Play className="w-4 h-4" />,
          onClick: () => {},
        }}
      />
    </div>
  ),
};

export const List: Story = {
  render: (args) => (
    <div className="w-[860px] max-w-full">
      <EntityCard
        {...args}
        variant="list"
        primaryAction={{ label: 'Open', onClick: () => {} }}
      />
    </div>
  ),
};

export const WithHero: Story = {
  render: (args) => (
    <div className="w-[340px]">
      <EntityCard
        {...args}
        hero={
          <div className="h-32 bg-primary-50 flex items-center justify-center text-primary text-[13px]">
            Chart preview
          </div>
        }
      />
    </div>
  ),
};

export const Selectable: Story = {
  render: (args) => {
    const [selected, setSelected] = useState(false);
    return (
      <div className="w-[340px]">
        <EntityCard
          {...args}
          title="customer-profiles"
          selectable
          isSelected={selected}
          onSelect={() => setSelected((v) => !v)}
          secondaryAction={
            <button
              onClick={() => setSelected((v) => !v)}
              className="flex items-center gap-2 h-9 px-4 border border-tremor-border rounded-[6px] text-[13px] text-gray-600 hover:border-primary hover:text-primary transition-colors"
            >
              <GitMerge className="w-4 h-4" />
              Select to merge
            </button>
          }
        />
      </div>
    );
  },
};

export const Disabled: Story = {
  render: (args) => (
    <div className="w-[340px]">
      <EntityCard
        {...args}
        disabled
        status={<Status status="locked" />}
        primaryAction={{ label: 'Open', onClick: () => {} }}
      />
    </div>
  ),
};
