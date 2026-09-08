import type { Meta, StoryObj } from '@storybook/nextjs';
import { Loading } from './Loading';

const meta = {
  title: 'UI/Loading',
  component: Loading,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Loading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
