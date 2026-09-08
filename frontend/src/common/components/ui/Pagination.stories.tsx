import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Pagination, { DEFAULT_PAGE_SIZE_OPTIONS } from './Pagination';
import '@/i18n';

const meta = {
  title: 'UI/Pagination',
  component: Pagination,
  parameters: { layout: 'centered' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['numbered', 'simple'],
      table: {
        type: { summary: "'numbered' | 'simple'" },
        defaultValue: { summary: 'numbered' },
      },
    },
    currentPage: { control: false },
    onPageChange: { control: false },
    onPageSizeChange: { control: false },
  },
  args: {
    currentPage: 1,
    totalItems: 137,
    pageSize: 10,
    onPageChange: () => {},
  },
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({
  totalItems = 137,
  variant,
  withPageSize = false,
  isLoading,
  showSummary,
}: {
  totalItems?: number;
  variant?: 'numbered' | 'simple';
  withPageSize?: boolean;
  isLoading?: boolean;
  showSummary?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  return (
    <div className="w-[760px] max-w-full">
      <Pagination
        currentPage={page}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={setPage}
        variant={variant}
        isLoading={isLoading}
        showSummary={showSummary}
        pageSizeOptions={withPageSize ? DEFAULT_PAGE_SIZE_OPTIONS : undefined}
        onPageSizeChange={
          withPageSize
            ? (size) => {
                setPageSize(size);
                setPage(1);
              }
            : undefined
        }
      />
    </div>
  );
}

export const Numbered: Story = {
  render: () => <Demo />,
};

export const Simple: Story = {
  render: () => <Demo variant="simple" />,
};

export const WithPageSize: Story = {
  render: () => <Demo withPageSize />,
};

export const ManyPages: Story = {
  render: () => <Demo totalItems={2431} />,
};

export const Loading: Story = {
  render: () => <Demo isLoading />,
};
