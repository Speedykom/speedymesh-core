import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Dropdown from './Dropdown';

const meta = {
  title: 'UI/Dropdown',
  component: Dropdown,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof Dropdown>;

export default meta;
type Story = StoryObj<typeof meta>;

const FRUIT_OPTIONS = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry', disabled: true },
  { value: 'date', label: 'Date' },
];

const USER_OPTIONS = [
  {
    value: 'u1',
    label: 'ana.dev',
    description: 'hello@speedykom.de',
    badge: (
      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 whitespace-nowrap">
        Available
      </span>
    ),
  },
  {
    value: 'u2',
    label: 'marc.lead',
    description: 'hello@speedykom.de',
    badge: (
      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 whitespace-nowrap">
        Admin of Data Team
      </span>
    ),
  },
];

export const Default: Story = {
  args: {
    options: FRUIT_OPTIONS,
    value: null,
    onChange: () => {},
    placeholder: 'Select a fruit…',
  },
  render: function DefaultStory(args) {
    const [value, setValue] = useState<string | null>(args.value);
    return (
      <div className="w-64">
        <Dropdown {...args} value={value} onChange={setValue} />
      </div>
    );
  },
};

export const Searchable: Story = {
  args: {
    options: FRUIT_OPTIONS,
    value: null,
    onChange: () => {},
    placeholder: 'Select a fruit…',
    searchable: true,
    searchPlaceholder: 'Search fruit…',
  },
  render: function SearchableStory(args) {
    const [value, setValue] = useState<string | null>(args.value);
    return (
      <div className="w-64">
        <Dropdown {...args} value={value} onChange={setValue} />
      </div>
    );
  },
};

export const WithDescriptionAndBadge: Story = {
  args: {
    options: USER_OPTIONS,
    value: 'u2',
    onChange: () => {},
    placeholder: 'Select a user…',
    searchable: true,
  },
  render: function RichStory(args) {
    const [value, setValue] = useState<string | null>(args.value);
    return (
      <div className="w-80">
        <Dropdown {...args} value={value} onChange={setValue} />
      </div>
    );
  },
};

export const Loading: Story = {
  args: {
    options: [],
    value: null,
    onChange: () => {},
    placeholder: 'Select…',
    loading: true,
  },
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('button');
    button?.click();
  },
};

export const Empty: Story = {
  args: {
    options: [],
    value: null,
    onChange: () => {},
    placeholder: 'Select…',
    emptyMessage: 'Nothing to show.',
  },
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('button');
    button?.click();
  },
};

export const Disabled: Story = {
  args: {
    options: FRUIT_OPTIONS,
    value: 'apple',
    onChange: () => {},
    disabled: true,
  },
};
