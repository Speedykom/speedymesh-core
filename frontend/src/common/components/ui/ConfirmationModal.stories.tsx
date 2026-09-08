import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import ConfirmationModal, {
  type ConfirmationModalProps,
} from './ConfirmationModal';
import Button from './Button';

const meta = {
  title: 'UI/ConfirmationModal',
  component: ConfirmationModal,
  parameters: { layout: 'centered' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['success', 'danger', 'warning', 'info'],
      table: {
        type: { summary: "'success' | 'danger' | 'warning' | 'info'" },
        defaultValue: { summary: 'info' },
      },
    },
    onClose: { control: false },
    onConfirm: { control: false },
    icon: { control: false, table: { type: { summary: 'ReactNode' } } },
    title: { table: { type: { summary: 'ReactNode' } } },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    onClose: () => {},
    title: 'Remove user?',
    message: 'The user loses access to every team they belong to.',
    confirmLabel: 'Remove',
    cancelLabel: 'Cancel',
    variant: 'danger',
  },
} satisfies Meta<typeof ConfirmationModal>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo({
  trigger,
  ...props
}: Omit<ConfirmationModalProps, 'onClose'> & { trigger: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {trigger}
      </Button>
      {open && <ConfirmationModal {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

const slowConfirm = () => new Promise<void>((r) => setTimeout(r, 1200));

export const Playground: Story = {
  render: (args) => <Demo {...args} trigger="Open confirmation" />,
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Demo
        trigger="Danger"
        variant="danger"
        title="Delete data product?"
        message="This permanently removes the product and its versions."
        detail="orders-events"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={slowConfirm}
        loadingLabel="Deleting…"
      />
      <Demo
        trigger="Warning"
        variant="warning"
        title="Unsaved changes"
        message="Leaving now discards your edits."
        warning="Draft contracts are not recoverable once discarded."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
      />
      <Demo
        trigger="Info"
        variant="info"
        title="Sync schemas?"
        message="Schemas are re-imported from the source registry."
        confirmLabel="Sync"
        cancelLabel="Cancel"
      />
      <Demo
        trigger="Success"
        variant="success"
        solidIcon
        title="Invitation sent"
        message="The user received an email with next steps."
        confirmLabel="Close"
      />
    </div>
  ),
};

export const HoldToConfirm: Story = {
  render: () => (
    <Demo
      trigger="Hold to confirm"
      variant="danger"
      title="Purge all backups?"
      message="Every stored backup is deleted."
      confirmLabel="Purge"
      cancelLabel="Cancel"
      confirmHoldMs={3000}
      holdingLabel="Purging in 3s — click Cancel to abort"
      onConfirm={slowConfirm}
    />
  ),
};

export const TypeToConfirm: Story = {
  render: () => (
    <Demo
      trigger="Type to confirm"
      variant="danger"
      title="Delete organization?"
      message="All teams, users and data products are removed."
      confirmLabel="Delete organization"
      cancelLabel="Cancel"
      requireConfirmationText="acme-corp"
      confirmationPrompt={
        <>
          Type <strong>acme-corp</strong> to confirm.
        </>
      }
      confirmationMismatch="The name does not match."
      onConfirm={slowConfirm}
      loadingLabel="Deleting…"
    />
  ),
};

export const AcknowledgeOnly: Story = {
  render: () => (
    <Demo
      trigger="Acknowledge popup"
      variant="success"
      solidIcon
      title="Pipeline created"
      message="Your pipeline runs on the configured schedule."
      confirmLabel="Close"
    />
  ),
};

export const WithChildren: Story = {
  render: () => (
    <Demo
      trigger="With body content"
      variant="danger"
      title="Delete team?"
      message="These resources are affected:"
      confirmLabel="Delete"
      cancelLabel="Cancel"
      maxWidthClassName="max-w-[520px]"
    >
      <ul className="text-[13px] text-gray-600 border border-gray-200 rounded-lg divide-y divide-gray-100">
        {['orders-events', 'customer-profiles', 'billing-exports'].map(
          (name) => (
            <li key={name} className="px-3 py-2">
              {name}
            </li>
          )
        )}
      </ul>
    </Demo>
  ),
};
