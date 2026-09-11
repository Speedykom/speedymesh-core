import type { Meta, StoryObj } from '@storybook/nextjs';
import { Plus, Filter, Bell, Trash2, Edit3, ChevronDown } from 'lucide-react';
import Button from './Button';

const meta = {
  title: 'UI/Button',
  component: Button,
  parameters: {
    layout: 'centered',
  },
  argTypes: {
    type: {
      control: 'select',
      options: ['button', 'submit', 'reset'],
      table: { type: { summary: "'button' | 'submit' | 'reset'" } },
    },
    variant: {
      control: 'select',
      options: [
        'primary',
        'secondary',
        'outline',
        'neutral',
        'ghost',
        'danger',
        'warning',
        'ghost-danger',
        'outline-danger',
        'ghost-round',
        'link',
      ],
      table: {
        type: {
          summary:
            "'primary' | 'secondary' | 'outline' | 'neutral' | 'ghost' | 'danger' | 'warning' | 'ghost-danger' | 'outline-danger' | 'ghost-round' | 'link'",
        },
        defaultValue: { summary: 'primary' },
      },
    },
    size: {
      control: 'select',
      options: ['xs', 'sm', 'md', 'lg', 'xl'],
      table: { type: { summary: "'xs' | 'sm' | 'md' | 'lg' | 'xl'" } },
    },
    hoverAnimation: {
      control: 'select',
      options: ['none', 'lift', 'scale', 'fade'],
      table: { type: { summary: "'none' | 'lift' | 'scale' | 'fade'" } },
    },
    iconPlacement: {
      control: 'select',
      options: ['start', 'end'],
      table: { type: { summary: "'start' | 'end'" } },
    },
    icon: {
      control: false,
      table: { type: { summary: 'ComponentType<SVGProps<SVGSVGElement>>' } },
    },
    loading: { table: { type: { summary: 'boolean' } } },
    loadingIndicator: {
      control: false,
      table: { type: { summary: 'ReactNode' } },
    },
    badge: { control: false, table: { type: { summary: 'ReactNode' } } },
    badgeClassName: { table: { type: { summary: 'string' } } },
    className: { table: { type: { summary: 'string' } } },
    children: { table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    variant: 'primary',
    size: 'md',
    children: 'Create Team',
  },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: {
    icon: Plus,
  },
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-tremor-default font-semibold text-secondary-700">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-4 p-6 border border-secondary-100 rounded-tremor-default bg-secondary-50/30">
        {children}
      </div>
    </section>
  );
}

export const Variants: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="Variants">
      <Button variant="primary" icon={Plus}>
        Create Team
      </Button>
      <Button variant="secondary" icon={Filter}>
        Filters
      </Button>
      <Button variant="outline">Outline</Button>
      <Button variant="neutral">Neutral</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="link" icon={Plus}>
        Link
      </Button>
      <Button variant="danger" icon={Trash2}>
        Delete
      </Button>
      <Button variant="ghost-danger" icon={Trash2}>
        Delete (text)
      </Button>
      <Button variant="outline-danger" icon={Trash2}>
        Revoke
      </Button>
      <Button variant="warning">Warning</Button>
    </Section>
  ),
};

export const Sizes: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="Sizes">
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button size="md">Medium</Button>
      <Button size="lg">Large</Button>
      <Button size="xl">Extra large</Button>
    </Section>
  ),
};

export const IconPlacement: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="Icon placement (start | end)">
      <Button icon={Plus} iconPlacement="start">
        Leading icon
      </Button>
      <Button icon={ChevronDown} iconPlacement="end">
        Trailing icon
      </Button>
    </Section>
  ),
};

export const IconOnly: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="Icon-only">
      <Button variant="ghost-round" icon={Bell} aria-label="Notifications" />
      <Button
        variant="ghost-round"
        icon={Bell}
        aria-label="Notifications, 3 unread"
        badge={<span className="w-2.5 h-2.5 rounded-full bg-danger block" />}
      />
      <Button variant="ghost-round" icon={Edit3} aria-label="Edit" size="sm" />
      <Button variant="ghost-round" icon={Edit3} aria-label="Edit" size="lg" />
      <Button
        variant="ghost-danger"
        icon={Trash2}
        className="w-8 h-8 p-0"
        aria-label="Cancel invitation"
      />
    </Section>
  ),
};

export const HoverAnimations: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="Hover animations">
      <Button>Default (variant hover only)</Button>
      <Button hoverAnimation="lift">Lift</Button>
      <Button hoverAnimation="scale">Scale</Button>
      <Button hoverAnimation="fade">Fade</Button>
    </Section>
  ),
};

export const States: Story = {
  args: { children: undefined },
  render: () => (
    <Section title="States">
      <Button disabled>Disabled</Button>
      <Button loading>Loading</Button>
      <Button variant="secondary" disabled icon={Filter}>
        Disabled secondary
      </Button>
      <Button
        variant="ghost-round"
        icon={Bell}
        aria-label="Notifications"
        loading
      />
    </Section>
  ),
};
