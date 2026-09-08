import type { Meta, StoryObj } from '@storybook/nextjs';
import { Unauthorized } from './Unauth';

const meta = {
  title: 'UI/Unauth',
  component: Unauthorized,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Unauthorized>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
