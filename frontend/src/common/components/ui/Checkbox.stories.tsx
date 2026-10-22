import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Checkbox from './Checkbox';

const meta = {
  title: 'UI/Checkbox',
  component: Checkbox,
  parameters: { layout: 'centered' },
  args: { 'aria-label': 'Example' },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(props: Partial<React.ComponentProps<typeof Checkbox>>) {
  const [checked, setChecked] = useState(true);
  return (
    <Checkbox
      aria-label="Example"
      {...props}
      checked={checked}
      onChange={(e) => setChecked(e.target.checked)}
    />
  );
}

export const Playground: Story = { render: () => <Demo /> };

export const States: StoryObj = {
  render: () => (
    <div className="flex items-center gap-4">
      <Checkbox aria-label="Unchecked" checked={false} onChange={() => {}} />
      <Checkbox aria-label="Checked" checked onChange={() => {}} />
      <Checkbox
        aria-label="Some selected"
        checked={false}
        indeterminate
        onChange={() => {}}
      />
      <Checkbox
        aria-label="Disabled"
        checked={false}
        disabled
        onChange={() => {}}
      />
      <Checkbox
        aria-label="Disabled checked"
        checked
        disabled
        onChange={() => {}}
      />
    </div>
  ),
};
