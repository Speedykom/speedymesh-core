import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import Switch from './Switch';

const meta = {
  title: 'UI/Switch',
  component: Switch,
  parameters: { layout: 'centered' },
  argTypes: { onChange: { control: false } },
  args: { checked: false, onChange: () => {}, 'aria-label': 'Example' },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(props: Partial<React.ComponentProps<typeof Switch>>) {
  const [checked, setChecked] = useState(true);
  return (
    <Switch
      aria-label="Example"
      {...props}
      checked={checked}
      onChange={setChecked}
    />
  );
}

export const Playground: Story = { render: () => <Demo /> };

export const Variants: StoryObj = {
  render: () => (
    <div className="flex flex-col items-start gap-4">
      <Demo size="sm" />
      <Demo size="md" stateLabel={{ on: 'On', off: 'Off' }} />
      <Demo size="lg" offTone="danger" stateLabel={{ on: 'On', off: 'Off' }} />
      <Demo disabled />
      <Demo busy />
    </div>
  ),
};
