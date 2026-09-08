import type { Meta, StoryObj } from '@storybook/nextjs';
import { BackButton } from './BackButton';

const meta = {
  title: 'UI/BackButton',
  component: BackButton,
  parameters: { layout: 'centered' },
  args: {
    label: 'Back to data products',
    onClick: () => {},
  },
} satisfies Meta<typeof BackButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
