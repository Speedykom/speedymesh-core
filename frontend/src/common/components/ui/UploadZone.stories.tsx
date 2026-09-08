import type { Meta, StoryObj } from '@storybook/nextjs';
import { UploadZone, type UploadZoneFile } from './UploadZone';

const mkFile = (name: string, size: number) =>
  new File([new Uint8Array(size)], name, { type: 'application/octet-stream' });

const files: UploadZoneFile[] = [
  { file: mkFile('orders-contract.yaml', 4_213), status: 'success' },
  {
    file: mkFile('customers-schema.json', 18_704),
    status: 'uploading',
    progress: 45,
  },
  { file: mkFile('backup-2026-08.sql', 1_262_144), status: 'error' },
  { file: mkFile('notes.txt', 812) },
];

const statusLabels = {
  pending: 'Pending',
  uploading: 'Uploading',
  success: 'Uploaded',
  error: 'Failed',
};

const meta = {
  title: 'UI/UploadZone',
  component: UploadZone,
  parameters: { layout: 'centered' },
  argTypes: {
    size: {
      control: 'select',
      options: ['sm', 'md'],
      table: {
        type: { summary: "'sm' | 'md'" },
        defaultValue: { summary: 'md' },
      },
    },
    files: { control: false, table: { type: { summary: 'UploadZoneFile[]' } } },
    icon: { control: false, table: { type: { summary: 'ReactNode' } } },
    onDropAccepted: { control: false },
    onDropRejected: { control: false },
    onRemoveFile: { control: false },
    validator: { control: false },
    accept: { control: false },
  },
  args: {
    idleLabel: 'Drag & drop files here, or click to browse',
    dragActiveLabel: 'Drop the files to upload',
    helperText: 'YAML, JSON or SQL up to 10 MB',
    actionLabel: 'Browse files',
  },
} satisfies Meta<typeof UploadZone>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: (args) => (
    <div className="w-[560px] max-w-full">
      <UploadZone {...args} />
    </div>
  ),
};

export const WithFiles: Story = {
  render: (args) => (
    <div className="w-[560px] max-w-full">
      <UploadZone
        {...args}
        files={files}
        statusLabels={statusLabels}
        selectedFilesLabel="Selected files"
        fileCountLabel="files"
        onRemoveFile={() => {}}
      />
    </div>
  ),
};

export const WithError: Story = {
  render: (args) => (
    <div className="w-[560px] max-w-full">
      <UploadZone
        {...args}
        error="backup-2026-08.sql exceeds the 10 MB limit."
      />
    </div>
  ),
};

export const Small: Story = {
  render: (args) => (
    <div className="w-[420px] max-w-full">
      <UploadZone {...args} size="sm" actionLabel={undefined} />
    </div>
  ),
};

export const Disabled: Story = {
  render: (args) => (
    <div className="w-[560px] max-w-full">
      <UploadZone {...args} disabled />
    </div>
  ),
};
