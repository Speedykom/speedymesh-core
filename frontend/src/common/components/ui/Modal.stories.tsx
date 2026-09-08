import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Modal from './Modal';
import Button from './Button';

const meta = {
  title: 'UI/Modal',
  component: Modal,
  parameters: { layout: 'centered' },
  argTypes: {
    isOpen: { control: false },
    onClose: { control: false },
    title: { table: { type: { summary: 'string | ReactNode' } } },
    maxWidth: {
      table: {
        type: { summary: 'string' },
        defaultValue: { summary: '560px' },
      },
    },
    footer: { control: false, table: { type: { summary: 'ReactNode' } } },
    customHeader: { control: false, table: { type: { summary: 'ReactNode' } } },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    isOpen: false,
    onClose: () => {},
    title: 'Invite user',
    subtitle: 'They will receive an email invitation.',
    children: (
      <p className="text-[14px] text-gray-600">
        Body content goes here — forms, text, anything scrollable.
      </p>
    ),
  },
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({
  trigger = 'Open modal',
  ...args
}: ComponentProps<typeof Modal> & { trigger?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{trigger}</Button>
      <Modal {...args} isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}

export const Playground: Story = {
  render: (args) => <Demo {...args} />,
};

export const WithFooter: Story = {
  render: (args) => (
    <Demo
      {...args}
      trigger="Open modal with footer"
      footer={
        <>
          <Button variant="neutral">Cancel</Button>
          <Button>Save</Button>
        </>
      }
    />
  ),
};

export const CustomHeader: Story = {
  render: (args) => (
    <Demo
      {...args}
      trigger="Open custom header"
      customHeader={
        <div className="px-6 pt-6 pb-4 bg-primary-50 rounded-t-2xl">
          <h2 className="text-[18px] font-semibold text-primary">
            Custom header
          </h2>
        </div>
      }
    />
  ),
};

export const LongContent: Story = {
  render: (args) => (
    <Demo {...args} trigger="Open long content" height="420px">
      {Array.from({ length: 12 }, (_, i) => (
        <p key={i} className="text-[14px] text-gray-600 mb-4">
          Paragraph {i + 1} — the body scrolls while header and footer stay
          pinned.
        </p>
      ))}
    </Demo>
  ),
};
