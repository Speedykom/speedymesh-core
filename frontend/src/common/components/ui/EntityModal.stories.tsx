import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs';
import { FileText, Settings2, ShieldCheck } from 'lucide-react';
import { EntityModal, type EntityModalStep } from './EntityModal';
import Button from './Button';

const steps: EntityModalStep[] = [
  {
    label: 'Details',
    icon: FileText,
    title: 'Product details',
    subtitle: 'Name and describe the data product.',
  },
  {
    label: 'Configuration',
    icon: Settings2,
    title: 'Configuration',
    subtitle: 'Choose the source and refresh schedule.',
  },
  {
    label: 'Review',
    icon: ShieldCheck,
    title: 'Review & create',
    subtitle: 'Check everything before creating.',
  },
];

const meta = {
  title: 'UI/EntityModal',
  component: EntityModal,
  parameters: { layout: 'centered' },
  argTypes: {
    steps: {
      control: false,
      table: { type: { summary: 'EntityModalStep[]' } },
    },
    visitedSteps: {
      control: false,
      table: { type: { summary: 'Set<number>' } },
    },
    isOpen: { control: false },
    onClose: { control: false },
    isStepValid: { control: false },
    onStepClick: { control: false },
    onPrevious: { control: false },
    onNext: { control: false },
    onSubmit: { control: false },
    children: { control: false, table: { type: { summary: 'ReactNode' } } },
  },
  args: {
    isOpen: false,
    onClose: () => {},
    title: 'Create data product',
    subtitle: 'A guided setup in three steps.',
    steps,
    currentStep: 0,
    visitedSteps: new Set([0]),
    isStepValid: () => true,
    onStepClick: () => {},
    onPrevious: () => {},
    onNext: () => {},
    onSubmit: () => {},
    children: null,
  },
} satisfies Meta<typeof EntityModal>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(args: Story['args']) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(new Set([0]));

  const goTo = (next: number) => {
    setStep(next);
    setVisited((v) => new Set(v).add(next));
  };

  const close = () => {
    setOpen(false);
    setStep(0);
    setVisited(new Set([0]));
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>Create data product</Button>
      <EntityModal
        {...args}
        title={args?.title ?? 'Create data product'}
        steps={steps}
        isOpen={open}
        onClose={close}
        currentStep={step}
        visitedSteps={visited}
        isStepValid={() => true}
        onStepClick={goTo}
        onPrevious={() => goTo(step - 1)}
        onNext={() => goTo(step + 1)}
        onSubmit={close}
      >
        <p className="text-[14px] text-gray-600">
          Step {step + 1} content — the wizard form for “{steps[step].label}”
          renders here.
        </p>
      </EntityModal>
    </>
  );
}

export const Default: Story = {
  render: (args) => <Demo {...args} />,
};

export const Submitting: Story = {
  render: (args) => (
    <Demo {...args} currentStep={2} isSubmitting submitLabel="Creating…" />
  ),
};
