import type { Meta, StoryObj } from '@storybook/nextjs';
import { ActivityFeed } from './ActivityFeed';

const meta = {
  title: 'UI/ActivityFeed',
  component: ActivityFeed,
} satisfies Meta<typeof ActivityFeed>;

export default meta;
type Story = StoryObj<typeof meta>;

const now = new Date();
const minutesAgo = (m: number) =>
  new Date(now.getTime() - m * 60_000).toISOString();

const sampleActivities = [
  {
    id: '1',
    event_type: 'DATA_PRODUCT_CREATED',
    resource_name: 'Vaccination Coverage',
    user_name: 'Amara Okafor',
    timestamp: minutesAgo(5),
  },
  {
    id: '2',
    event_type: 'ACCESS_REQUEST_APPROVED',
    resource_name: 'National Facility Registry',
    user_name: 'Jonas Meyer',
    timestamp: minutesAgo(42),
  },
  {
    id: '3',
    event_type: 'PIPELINE_DELETED',
    resource_name: 'legacy-etl-v1',
    user_name: 'Amara Okafor',
    timestamp: minutesAgo(180),
  },
];

export const Default: Story = {
  args: {
    activities: sampleActivities,
    isLoading: false,
    noActivityLabel: 'No recent activity',
    viewAllLabel: 'View all',
    viewAllHref: '#',
  },
};

export const Loading: Story = {
  args: {
    activities: [],
    isLoading: true,
    noActivityLabel: 'No recent activity',
  },
};

export const Empty: Story = {
  args: {
    activities: [],
    isLoading: false,
    noActivityLabel: 'No recent activity',
  },
};
