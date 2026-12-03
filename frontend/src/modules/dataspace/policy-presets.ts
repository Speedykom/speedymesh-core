import type { PolicyTemplate } from './interface';

// The built-in policy templates the publish wizard offers as presets. Picking
// one copies its rules onto the publication, and its id is kept as the
// publication's policy_template_ref; the publication's own rules are what the
// backend stores and serves. Storing templates on the backend, and proposing
// new ones, is a follow-up (ADR §5), so these are the only templates for now.
export const POLICY_PRESETS: PolicyTemplate[] = [
  {
    id: 'pol-standard-research',
    name: 'Standard Research Use',
    summary: 'Default terms for research and program-monitoring use cases.',
    clauses: [
      {
        id: 'pol-standard-research-1',
        type: 'permission',
        action: 'use',
        constraint: {
          leftOperand: 'purpose',
          operator: 'eq',
          rightOperand: 'research and program monitoring',
        },
        authoredBy: 'system',
      },
      {
        id: 'pol-standard-research-2',
        type: 'prohibition',
        action: 'extract',
        constraint: {
          leftOperand: 'purpose',
          operator: 'eq',
          rightOperand: 're-identification of individuals',
        },
        authoredBy: 'system',
      },
      {
        id: 'pol-standard-research-3',
        type: 'duty',
        action: 'inform',
        constraint: {
          leftOperand: 'elapsedTime',
          operator: 'lteq',
          rightOperand: 'P2D',
        },
        authoredBy: 'system',
      },
    ],
  },
  {
    id: 'pol-emergency-access',
    name: 'Public Health Emergency Access',
    summary: 'Expedited terms for active outbreak response.',
    clauses: [
      {
        id: 'pol-emergency-access-1',
        type: 'permission',
        action: 'use',
        constraint: {
          leftOperand: 'purpose',
          operator: 'eq',
          rightOperand: 'declared public health emergency response',
        },
        authoredBy: 'system',
      },
      {
        id: 'pol-emergency-access-2',
        type: 'duty',
        action: 'delete',
        constraint: {
          leftOperand: 'elapsedTime',
          operator: 'lteq',
          rightOperand: 'P90D',
        },
        authoredBy: 'system',
      },
      {
        id: 'pol-emergency-access-3',
        type: 'prohibition',
        action: 'distribute',
        authoredBy: 'system',
      },
    ],
  },
];
