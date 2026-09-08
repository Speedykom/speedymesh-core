import type { Meta, StoryObj } from '@storybook/nextjs';
import { ErrorState } from './ErrorState';

const meta = {
  title: 'UI/ErrorState',
  component: ErrorState,
  parameters: { layout: 'centered' },
  args: {
    title: 'Something went wrong',
    description: 'We could not load this page. Try again in a moment.',
  },
} satisfies Meta<typeof ErrorState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithActions: Story = {
  args: {
    onRetry: () => {},
    retryLabel: 'Try again',
    onHome: () => {},
    homeLabel: 'Go home',
  },
};

export const WithSupportCode: Story = {
  args: {
    supportCode: 'ERR-7F3A-2026',
    supportCodeLabel: 'Support code',
    onRetry: () => {},
    retryLabel: 'Try again',
  },
};

export const WithDetail: Story = {
  args: {
    detail:
      'TypeError: Cannot read properties of undefined (reading "schema")\n    at ContractView (contract-view.tsx:42:18)',
    onRetry: () => {},
    retryLabel: 'Try again',
  },
};
