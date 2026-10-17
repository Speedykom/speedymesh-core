import type { Template } from '../interface';

export type PipelineDraftFormData = {
  name: string;
  description: string;
  urlName: string;
  userName: string;
  password: string;
  orgUnitLevel: string;
  period: string;
  dataElements: string[];
};

export type PipelineDraft = {
  formData: PipelineDraftFormData;
  selectedTemplate?: Template;
  cohisConfig: { token: string };
  selectedCohisDatasets: string[];
  currentStep: number;
};

// Credentials must never reach localStorage, even though the rest of the
// form is restorable — see SPEED-1099.
export function buildPipelineDraftSnapshot(
  input: PipelineDraft
): PipelineDraft {
  return {
    ...input,
    formData: { ...input.formData, password: '' },
    cohisConfig: { token: '' },
  };
}
