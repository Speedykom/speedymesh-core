import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import { FilterPanel, type FilterSection } from './FilterPanel';

const meta = {
  title: 'UI/FilterPanel',
  component: FilterPanel,
  parameters: { layout: 'centered' },
  argTypes: {
    align: {
      control: 'select',
      options: ['left', 'right'],
      table: {
        type: { summary: "'left' | 'right'" },
        defaultValue: { summary: 'right' },
      },
    },
    width: {
      table: { type: { summary: 'string' }, defaultValue: { summary: 'w-72' } },
    },
    sections: {
      control: false,
      table: { type: { summary: 'FilterSection[]' } },
    },
    onClear: { control: false },
  },
  args: {
    sections: [],
    activeCount: 0,
    onClear: () => {},
    label: 'Filters',
    clearLabel: 'Clear all',
  },
} satisfies Meta<typeof FilterPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({
  align,
  extraSections = [],
}: {
  align?: 'left' | 'right';
  extraSections?: FilterSection[];
}) {
  const [status, setStatus] = useState('all');
  const [types, setTypes] = useState<string[]>([]);

  const sections: FilterSection[] = [
    {
      type: 'radio-list',
      label: 'Status',
      value: status,
      onChange: setStatus,
      options: [
        { value: 'all', label: 'All', count: 24 },
        { value: 'active', label: 'Active', count: 18, dot: '#22c55e' },
        { value: 'inactive', label: 'Inactive', count: 6, dot: '#9ca3af' },
      ],
    },
    {
      type: 'chip-group-multi',
      label: 'Type',
      value: types,
      onChange: setTypes,
      options: [
        { value: 'source', label: 'Source', count: 9 },
        { value: 'consumer', label: 'Consumer', count: 12 },
        { value: 'derived', label: 'Derived', count: 3 },
      ],
    },
    ...extraSections,
  ];

  const activeCount = (status !== 'all' ? 1 : 0) + types.length;

  return (
    <div className="min-h-[420px] pt-2">
      <FilterPanel
        sections={sections}
        activeCount={activeCount}
        onClear={() => {
          setStatus('all');
          setTypes([]);
        }}
        label="Filters"
        clearLabel="Clear all"
        align={align}
      />
    </div>
  );
}

export const Playground: Story = {
  render: (args) => <Demo align={args.align} />,
};

export const CustomSection: Story = {
  render: () => (
    <Demo
      extraSections={[
        {
          type: 'custom',
          label: 'Updated after',
          content: (
            <input
              type="date"
              className="w-full h-[36px] px-2 border border-tremor-border rounded-[8px] text-[13px] text-gray-600"
            />
          ),
        },
      ]}
    />
  ),
};

export const AlignLeft: Story = {
  render: () => <Demo align="left" />,
};
