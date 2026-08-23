import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { SearchInput } from './SearchInput';

const meta = {
  title: 'UI/SearchInput',
  component: SearchInput,
  parameters: {
    layout: 'centered',
  },
  argTypes: {
    debounceMs: {
      control: 'number',
      table: { type: { summary: 'number' }, defaultValue: { summary: '300' } },
    },
    minChars: {
      control: 'number',
      table: { type: { summary: 'number' }, defaultValue: { summary: '0' } },
    },
    isLoading: {
      control: 'boolean',
      table: {
        type: { summary: 'boolean' },
        defaultValue: { summary: 'false' },
      },
    },
    showClearButton: {
      control: 'boolean',
      table: {
        type: { summary: 'boolean' },
        defaultValue: { summary: 'true' },
      },
    },
    placeholder: { table: { type: { summary: 'string' } } },
    value: { table: { type: { summary: 'string' } } },
    onChange: {
      control: false,
      table: { type: { summary: '(value: string) => void' } },
    },
    className: { table: { type: { summary: 'string' } } },
  },
  args: {
    value: '',
    onChange: () => {},
    placeholder: 'Search…',
  },
} satisfies Meta<typeof SearchInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 w-80">
      <h2 className="text-tremor-default font-semibold text-secondary-700">
        {title}
      </h2>
      <div className="flex flex-col gap-4 p-6 border border-secondary-100 rounded-tremor-default bg-secondary-50/30">
        {children}
      </div>
    </section>
  );
}

export const Playground: Story = {
  args: {
    value: 'data product',
    placeholder: 'Search data products…',
  },
};

export const States: Story = {
  render: () => (
    <Section title="States">
      <SearchInput value="" onChange={() => {}} placeholder="Empty" />
      <SearchInput
        value="pipeline"
        onChange={() => {}}
        placeholder="With value + clear button"
      />
      <SearchInput
        value="loading…"
        onChange={() => {}}
        placeholder="Loading"
        isLoading
      />
      <SearchInput
        value="no clear"
        onChange={() => {}}
        placeholder="No clear button"
        showClearButton={false}
      />
    </Section>
  ),
};

export const MinChars: Story = {
  render: () => (
    <Section title="Min chars (2) — fires only after 2+ chars, resets below">
      <SearchInput
        value=""
        onChange={() => {}}
        placeholder="Type at least 2 characters…"
        minChars={2}
        debounceMs={500}
      />
    </Section>
  ),
};

export const Controlled: Story = {
  render: () => {
    const [value, setValue] = useState('');
    return (
      <Section title="Controlled — live debounced output">
        <SearchInput
          value={value}
          onChange={setValue}
          placeholder="Type to filter…"
        />
        <p className="text-sm text-gray-500">Debounced value: "{value}"</p>
      </Section>
    );
  },
};
