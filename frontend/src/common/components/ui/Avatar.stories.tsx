import type { Meta, StoryObj } from '@storybook/nextjs';
import { Avatar } from './Avatar';

const meta = {
  title: 'UI/Avatar',
  component: Avatar,
  parameters: { layout: 'centered' },
  argTypes: {
    size: {
      control: 'select',
      options: ['xs', 'sm', 'md', 'lg', 'xl'],
      table: {
        type: { summary: "'xs' | 'sm' | 'md' | 'lg' | 'xl'" },
        defaultValue: { summary: 'md' },
      },
    },
  },
  args: {
    firstName: 'Jane',
    lastName: 'Doe',
  },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-4">
      {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
        <Avatar key={size} size={size} firstName="Jane" lastName="Doe" />
      ))}
    </div>
  ),
};

export const DeterministicColors: Story = {
  render: () => (
    <div className="flex gap-3">
      {['Jane Doe', 'Sam Lee', 'Kim Novak', 'Ada Lovelace', 'Alan Turing'].map(
        (name) => (
          <Avatar key={name} name={name} />
        )
      )}
    </div>
  ),
};

export const WithImage: Story = {
  args: {
    imageSrc: '/speedymesh/favicon-speedymesh.png',
    alt: 'SpeedyMesh',
    size: 'lg',
  },
};

export const BrokenImageFallback: Story = {
  args: {
    imageSrc: '/does-not-exist.png',
    firstName: 'Jane',
    lastName: 'Doe',
    size: 'lg',
  },
};
