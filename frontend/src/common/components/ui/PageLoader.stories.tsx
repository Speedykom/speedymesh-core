import type { Meta, StoryObj } from '@storybook/nextjs';
import { PageLoader, InlineLoader } from './PageLoader';

const meta = {
  title: 'UI/PageLoader',
  component: PageLoader,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof PageLoader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Inline: Story = {
  render: () => <InlineLoader />,
};

export const InlineCustomLabel: Story = {
  render: () => <InlineLoader label="Fetching schemas…" />,
};
