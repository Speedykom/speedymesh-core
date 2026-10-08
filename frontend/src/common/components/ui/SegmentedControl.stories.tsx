import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import SegmentedControl from './SegmentedControl';

const meta = {
  title: 'UI/SegmentedControl',
  component: SegmentedControl,
  parameters: { layout: 'centered' },
  argTypes: {
    options: { control: false },
    value: { control: false },
    onChange: { control: false },
  },
  args: {
    options: [],
    value: '',
    onChange: () => {},
    'aria-label': 'Range',
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => {
    const [range, setRange] = useState('30d');
    return (
      <div className="flex items-center gap-4">
        <SegmentedControl
          aria-label="Date range"
          value={range}
          onChange={setRange}
          options={[
            { value: '7d', label: '7d' },
            { value: '30d', label: '30d' },
            { value: '90d', label: '90d' },
          ]}
        />
        <SegmentedControl
          size="sm"
          aria-label="Measure"
          value="calls"
          onChange={() => {}}
          options={[
            { value: 'calls', label: 'Calls' },
            { value: 'tokens', label: 'Tokens' },
          ]}
        />
      </div>
    );
  },
};
