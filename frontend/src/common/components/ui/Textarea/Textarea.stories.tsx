import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Textarea from './Textarea';

const meta = {
  title: 'UI/Textarea',
  component: Textarea,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: function DefaultStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-96">
        <Textarea
          label="Description"
          placeholder="Describe the purpose of this data product"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const WithCharCount: Story = {
  render: function CharCountStory() {
    const [value, setValue] = useState(
      'Let the team know why you need access.'
    );
    return (
      <div className="w-96">
        <Textarea
          label="Message"
          hint="Optional"
          maxLength={300}
          showCharCount
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const WithError: Story = {
  render: function ErrorStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-96">
        <Textarea
          label="Limitations"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error="This field is required."
        />
      </div>
    );
  },
};

export const Disabled: Story = {
  args: {
    label: 'Disabled field',
    value: 'Read only value',
    disabled: true,
  },
};
