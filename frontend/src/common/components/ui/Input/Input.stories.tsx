import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import { Search, Mail } from 'lucide-react';
import Input from './Input';

const meta = {
  title: 'UI/Input',
  component: Input,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: function DefaultStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-80">
        <Input
          label="Organization name"
          required
          placeholder="Enter organization name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const WithHint: Story = {
  render: function HintStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-80">
        <Input
          label="Team name"
          placeholder="Enter team name"
          hint="Must be unique within the organization."
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const WithError: Story = {
  render: function ErrorStory() {
    const [value, setValue] = useState('ab');
    return (
      <div className="w-80">
        <Input
          label="Object name"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error="Must be at least 3 characters."
        />
      </div>
    );
  },
};

export const WithLeadingIcon: Story = {
  render: function LeadingIconStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-80">
        <Input
          placeholder="Search…"
          leadingIcon={<Search className="w-4 h-4" />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const Email: Story = {
  render: function EmailStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-80">
        <Input
          type="email"
          label="Email"
          required
          placeholder="hello@speedykom.de"
          leadingIcon={<Mail className="w-4 h-4" />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const Password: Story = {
  render: function PasswordStory() {
    const [value, setValue] = useState('');
    return (
      <div className="w-80">
        <Input
          type="password"
          label="Password"
          required
          placeholder="Enter password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
    );
  },
};

export const WithCharCount: Story = {
  render: function CharCountStory() {
    const [value, setValue] = useState('Hello there');
    return (
      <div className="w-80">
        <Input
          label="Message"
          maxLength={20}
          showCharCount
          value={value}
          onChange={(e) => setValue(e.target.value)}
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
