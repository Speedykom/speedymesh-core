import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import { FileText, ShieldCheck, Table2 } from 'lucide-react';
import Tabs, { type TabItem } from './Tabs';

const meta = {
  title: 'UI/Tabs',
  component: Tabs,
  argTypes: {
    tabs: {
      control: false,
      table: { type: { summary: 'TabItem<K>[]' } },
    },
    activeKey: { control: false, table: { type: { summary: 'K' } } },
    onChange: { control: false },
  },
  args: {
    tabs: [],
    activeKey: '',
    onChange: () => {},
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({ tabs }: { tabs: TabItem[] }) {
  const [active, setActive] = useState(tabs[0].key);
  return (
    <div className="w-[640px] max-w-full">
      <Tabs tabs={tabs} activeKey={active} onChange={setActive} />
      <p className="text-[14px] text-gray-600">
        Active panel: <span className="font-medium">{active}</span>
      </p>
    </div>
  );
}

export const Default: Story = {
  render: () => (
    <Demo
      tabs={[
        { key: 'overview', label: 'Overview' },
        { key: 'schema', label: 'Schema' },
        { key: 'quality', label: 'Quality' },
      ]}
    />
  ),
};

export const WithCountsAndIcons: Story = {
  render: () => (
    <Demo
      tabs={[
        {
          key: 'overview',
          label: 'Overview',
          icon: <FileText className="w-4 h-4" />,
        },
        {
          key: 'schema',
          label: 'Schema',
          icon: <Table2 className="w-4 h-4" />,
          count: 12,
        },
        {
          key: 'quality',
          label: 'Quality checks',
          icon: <ShieldCheck className="w-4 h-4" />,
          count: 3,
        },
      ]}
    />
  ),
};

export const Pill: Story = {
  render: () => {
    const tabs: TabItem[] = [
      {
        key: 'calls',
        label: 'Calls',
        icon: <FileText className="w-4 h-4" />,
      },
      {
        key: 'usage',
        label: 'Usage',
        icon: <Table2 className="w-4 h-4" />,
      },
      {
        key: 'events',
        label: 'Events',
        icon: <ShieldCheck className="w-4 h-4" />,
        count: 3,
      },
    ];
    const [active, setActive] = useState(tabs[0].key);
    return (
      <div className="w-[640px] max-w-full">
        <Tabs
          variant="pill"
          tabs={tabs}
          activeKey={active}
          onChange={setActive}
        />
        <p className="text-[14px] text-gray-600">
          Active panel: <span className="font-medium">{active}</span>
        </p>
      </div>
    );
  },
};
