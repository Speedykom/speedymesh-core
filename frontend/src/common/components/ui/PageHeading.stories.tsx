import type { Meta, StoryObj } from '@storybook/nextjs';
import { Plus } from 'lucide-react';
import PageHeading from './PageHeading';
import Button from './Button';

const meta = {
  title: 'UI/PageHeading',
  component: PageHeading,
  argTypes: {
    title: { table: { type: { summary: 'ReactNode' } } },
    subtitle: { table: { type: { summary: 'ReactNode' } } },
    action: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    title: 'Data products',
    subtitle: 'Browse, publish and manage the data products in your mesh.',
  },
} satisfies Meta<typeof PageHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAction: Story = {
  args: {
    action: <Button icon={Plus}>Create data product</Button>,
  },
};

export const TitleOnly: Story = {
  args: {
    title: 'Settings',
    subtitle: undefined,
  },
};
