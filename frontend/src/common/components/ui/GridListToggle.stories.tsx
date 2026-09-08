import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import GridListToggle from './GridListToggle';

const meta = {
  title: 'UI/GridListToggle',
  component: GridListToggle,
  parameters: { layout: 'centered' },
  argTypes: {
    value: {
      control: false,
      table: { type: { summary: "'grid' | 'list'" } },
    },
    onChange: { control: false },
  },
  args: {
    value: 'grid',
    onChange: () => {},
  },
} satisfies Meta<typeof GridListToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => {
    const [view, setView] = useState<'grid' | 'list'>('grid');
    return (
      <div className="flex items-center gap-4">
        <GridListToggle value={view} onChange={setView} />
        <span className="text-[13px] text-gray-500">View: {view}</span>
      </div>
    );
  },
};
