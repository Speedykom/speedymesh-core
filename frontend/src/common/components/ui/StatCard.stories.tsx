import type { Meta, StoryObj } from '@storybook/nextjs';
import { Building2, Users, Database, GitBranch } from 'lucide-react';
import { StatCard } from './StatCard';

const meta = {
  title: 'UI/StatCard',
  component: StatCard,
  parameters: { layout: 'centered' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['row', 'hero', 'bar'],
      table: {
        type: { summary: "'row' | 'hero' | 'bar'" },
        defaultValue: { summary: 'row' },
      },
    },
    icon: { control: false, table: { type: { summary: 'ElementType' } } },
    value: { table: { type: { summary: 'ReactNode' } } },
    accent: {
      table: { type: { summary: 'string (Tailwind bg + text pair)' } },
    },
    borderColor: {
      table: { type: { summary: 'string (CSS color, bar only)' } },
    },
  },
  args: {
    label: 'Total organizations',
    value: 42,
    icon: Building2,
    accent: 'bg-primary/10 text-primary',
  },
} satisfies Meta<typeof StatCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { icon: Building2, accent: 'bg-primary/10 text-primary' },
};

export const Variants: StoryObj = {
  render: () => (
    <div className="flex flex-wrap items-start gap-4">
      <StatCard
        label="Data products"
        value={128}
        icon={Database}
        accent="bg-primary/10 text-primary"
      />
      <StatCard
        variant="hero"
        label="Active users"
        value={873}
        icon={Users}
        accent="bg-blue-50 text-blue-600"
      />
      <StatCard
        variant="bar"
        label="Failed pipelines"
        value={3}
        borderColor="#ef4444"
        className="w-56"
      />
    </div>
  ),
};

export const Loading: StoryObj = {
  render: () => (
    <div className="flex flex-wrap items-start gap-4">
      <StatCard
        loading
        label="Data products"
        value={0}
        icon={Database}
        accent="bg-primary/10 text-primary"
      />
      <StatCard
        loading
        variant="hero"
        label="Active users"
        value={0}
        icon={Users}
        accent="bg-blue-50 text-blue-600"
      />
      <StatCard
        loading
        variant="bar"
        label="Pipelines"
        value={0}
        borderColor="#56a09a"
        className="w-56"
      />
    </div>
  ),
};

export const Bar: Story = {
  args: {
    variant: 'bar',
    label: 'Open access requests',
    value: 7,
    borderColor: '#f59e0b',
    className: 'w-64',
  },
};

export const HeroGrid: StoryObj = {
  render: () => (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 min-w-[640px]">
      <StatCard
        variant="hero"
        label="Organizations"
        value={12}
        icon={Building2}
        accent="bg-primary/10 text-primary"
      />
      <StatCard
        variant="hero"
        label="Users"
        value={873}
        icon={Users}
        accent="bg-blue-50 text-blue-600"
      />
      <StatCard
        variant="hero"
        label="Data products"
        value={128}
        icon={Database}
        accent="bg-amber-50 text-amber-600"
      />
      <StatCard
        variant="hero"
        label="Pipelines"
        value={34}
        icon={GitBranch}
        accent="bg-green-50 text-green-600"
      />
    </div>
  ),
};

export const Tones: StoryObj = {
  render: () => (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 min-w-[640px]">
      {(['default', 'positive', 'warning', 'danger'] as const).map((tone) => (
        <StatCard
          key={tone}
          variant="hero"
          tone={tone}
          label={`Tone: ${tone}`}
          value={4.3}
          hint="0 reserved"
          icon={Database}
          accent="bg-primary/10 text-primary"
        />
      ))}
    </div>
  ),
};
