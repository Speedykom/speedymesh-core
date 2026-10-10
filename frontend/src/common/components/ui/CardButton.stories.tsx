import type { Meta, StoryObj } from '@storybook/nextjs';
import CardButton from './CardButton';

const meta = {
  title: 'UI/CardButton',
  component: CardButton,
  parameters: { layout: 'centered' },
  args: {
    className: 'p-5 w-72',
    children: (
      <div>
        <p className="text-base font-medium text-ink">Share your data</p>
        <p className="text-sm text-muted mt-1">
          Open the card to start sharing a data product.
        </p>
      </div>
    ),
  },
} satisfies Meta<typeof CardButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const Selectable: Story = {
  render: (args) => (
    <div className="flex gap-3">
      <CardButton {...args} selected={true} />
      <CardButton {...args} selected={false} />
    </div>
  ),
};
