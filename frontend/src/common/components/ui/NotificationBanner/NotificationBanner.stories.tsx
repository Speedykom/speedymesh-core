import type { Meta, StoryObj } from '@storybook/nextjs';
import { AlertCircle } from 'lucide-react';
import NotificationBanner from './NotificationBanner';

const meta = {
  title: 'UI/NotificationBanner',
  component: NotificationBanner,
  parameters: {
    layout: 'padded',
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['warning', 'danger'],
      table: {
        type: { summary: "'warning' | 'danger'" },
        defaultValue: { summary: 'warning' },
      },
    },
  },
  args: {
    icon: AlertCircle,
  },
} satisfies Meta<typeof NotificationBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Warning: Story = {
  args: {
    variant: 'warning',
    title: '2 publications need your review',
    description: 'Approve or reject them so publishers know where they stand.',
    action: { label: 'Review', href: '#' },
  },
};

export const Danger: Story = {
  args: {
    variant: 'danger',
    title: '1 of your publications was rejected',
    description: "Read the reviewer's reason, then edit and resubmit.",
    action: { label: 'See details', href: '#' },
  },
};

export const WithoutAction: Story = {
  args: {
    variant: 'warning',
    title: 'Your publication is awaiting approval',
    description:
      'An approver will review before it becomes discoverable in the catalogue.',
  },
};
