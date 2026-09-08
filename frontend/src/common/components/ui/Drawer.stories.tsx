import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Drawer from './Drawer';
import Button from './Button';

const meta = {
  title: 'UI/Drawer',
  component: Drawer,
  parameters: { layout: 'centered' },
  argTypes: {
    isOpen: { control: false },
    onClose: { control: false },
    placement: {
      control: 'select',
      options: ['left', 'right', 'top', 'bottom'],
      table: {
        type: { summary: "'left' | 'right' | 'top' | 'bottom'" },
        defaultValue: { summary: 'left' },
      },
    },
    width: { table: { type: { summary: 'number (px)' } } },
    title: { table: { type: { summary: 'string | ReactNode' } } },
    footer: { control: false, table: { type: { summary: 'ReactNode' } } },
    customHeader: { control: false, table: { type: { summary: 'ReactNode' } } },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    isOpen: false,
    onClose: () => {},
    title: 'Edit pipeline',
    children: (
      <p className="text-[14px] text-gray-600">
        Drawer body — forms and detail panels live here.
      </p>
    ),
  },
} satisfies Meta<typeof Drawer>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({
  trigger,
  ...args
}: ComponentProps<typeof Drawer> & { trigger: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {trigger}
      </Button>
      <Drawer {...args} isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}

export const Playground: Story = {
  render: (args) => <Demo {...args} trigger="Open drawer" />,
};

export const Placements: Story = {
  render: (args) => (
    <div className="flex flex-wrap gap-4">
      {(['left', 'right', 'top', 'bottom'] as const).map((placement) => (
        <Demo
          key={placement}
          {...args}
          placement={placement}
          trigger={`Open ${placement}`}
        />
      ))}
    </div>
  ),
};

export const WithFooter: Story = {
  render: (args) => (
    <Demo
      {...args}
      trigger="Open with footer"
      placement="right"
      footer={
        <div className="flex justify-end gap-3 py-2">
          <Button variant="neutral">Cancel</Button>
          <Button>Save</Button>
        </div>
      }
    />
  ),
};
