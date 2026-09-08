import type { Meta, StoryObj } from '@storybook/nextjs';
import Breadcrumbs from './Breadcrumbs';
import '@/i18n';

const meta = {
  title: 'UI/Breadcrumbs',
  component: Breadcrumbs,
} satisfies Meta<typeof Breadcrumbs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: {
    nextjs: { router: { asPath: '/home', pathname: '/home' } },
  },
};

export const NestedRoute: Story = {
  parameters: {
    nextjs: {
      router: {
        asPath: '/data-products/orders-events',
        pathname: '/data-products/[id]',
      },
    },
  },
};
