import type { Meta, StoryObj } from '@storybook/nextjs';
import Section from './Section';
import Button from '@/common/components/ui/Button';

const meta = {
  title: 'UI/Section',
  component: Section,
} satisfies Meta<typeof Section>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'Contract Metadata',
    children: (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Contract Name', value: 'orders-events' },
          { label: 'Current Version', value: '1.4.0' },
          { label: 'Created', value: 'Jul 20, 2026' },
          { label: 'Last Updated', value: 'Jul 28, 2026' },
        ].map((field) => (
          <div
            key={field.label}
            className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-1"
          >
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {field.label}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {field.value}
            </span>
          </div>
        ))}
      </div>
    ),
  },
};

export const WithAction: Story = {
  args: {
    title: 'Status & Ownership',
    action: (
      <Button variant="link" size="sm">
        Edit
      </Button>
    ),
    children: (
      <div className="grid grid-cols-2 gap-4">
        <div className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-[9px]">
          <span className="text-[12px] font-semibold leading-4 text-[#717171]">
            Status
          </span>
          <span className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 capitalize w-fit bg-green-100 text-green-800">
            active
          </span>
        </div>
        <div className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-2">
          <span className="text-[12px] font-semibold leading-4 text-[#717171]">
            Contract Owner
          </span>
          <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
            jane.doe
          </span>
        </div>
      </div>
    ),
  },
};

export const Stacked: Story = {
  args: {
    title: 'Stacked Example',
    children: null,
  },
  render: () => (
    <div className="flex flex-col gap-6 max-w-2xl">
      <Section title="Contract Metadata">
        <p className="text-[14px] text-[#717171]">Field grid goes here.</p>
      </Section>
      <hr className="border-[#EBE6E8]" />
      <Section title="Status & Ownership">
        <p className="text-[14px] text-[#717171]">Field grid goes here.</p>
      </Section>
    </div>
  ),
};
