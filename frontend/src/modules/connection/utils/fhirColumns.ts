// The FHIR template's columns as the wizard edits them. Mirrors the checks
// in backend/utils/update_hpl_file.py (fhir_columns), so a form the wizard
// accepts is one the backend accepts. Kept independent of application imports.

export interface FhirColumn {
  name: string;
  path: string;
}

/** Columns every row carries anyway; a chosen column may not reuse them. */
export const BASE_COLUMNS = [
  'resource_type',
  'id',
  'last_updated',
  'resource_json',
];

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PATH =
  /^[A-Za-z][A-Za-z0-9]*(\[\d+\])?(\.[A-Za-z][A-Za-z0-9]*(\[\d+\])?)*$/;
const RESOURCE = /^[A-Z][A-Za-z]+$/;

/** Suggested columns for the resources people read most. */
export const SUGGESTED_COLUMNS: Record<string, FhirColumn[]> = {
  Patient: [
    { name: 'gender', path: 'gender' },
    { name: 'birth_date', path: 'birthDate' },
    { name: 'family_name', path: 'name[0].family' },
    { name: 'given_name', path: 'name[0].given[0]' },
  ],
  Immunization: [
    { name: 'status', path: 'status' },
    { name: 'vaccine', path: 'vaccineCode.coding[0].display' },
    { name: 'patient', path: 'patient.reference' },
    { name: 'date', path: 'occurrenceDateTime' },
  ],
  Observation: [
    { name: 'status', path: 'status' },
    { name: 'code', path: 'code.coding[0].display' },
    { name: 'patient', path: 'subject.reference' },
    { name: 'date', path: 'effectiveDateTime' },
    { name: 'value', path: 'valueQuantity.value' },
    { name: 'unit', path: 'valueQuantity.unit' },
  ],
  Encounter: [
    { name: 'status', path: 'status' },
    { name: 'class', path: 'class.code' },
    { name: 'patient', path: 'subject.reference' },
    { name: 'start', path: 'period.start' },
    { name: 'end', path: 'period.end' },
  ],
  Condition: [
    { name: 'code', path: 'code.coding[0].display' },
    { name: 'clinical_status', path: 'clinicalStatus.coding[0].code' },
    { name: 'patient', path: 'subject.reference' },
    { name: 'onset', path: 'onsetDateTime' },
  ],
};

/** Offered when the server's own list cannot be read. */
export const COMMON_RESOURCES = [
  'Patient',
  'Immunization',
  'Observation',
  'Encounter',
  'Condition',
  'Procedure',
  'MedicationRequest',
  'DiagnosticReport',
  'AllergyIntolerance',
  'Practitioner',
  'Organization',
  'Location',
];

export function suggestedColumns(resource: string): FhirColumn[] {
  return (SUGGESTED_COLUMNS[resource] ?? []).map((c) => ({ ...c }));
}

/** What the backend receives: name=path;name=path (empty rows skipped). */
export function serializeColumns(columns: FhirColumn[]): string {
  return columns
    .filter((c) => c.name.trim() || c.path.trim())
    .map((c) => `${c.name.trim()}=${c.path.trim()}`)
    .join(';');
}

export type ColumnProblem = 'name' | 'path' | 'reserved' | 'duplicate';

/** One problem per row index, for the rows that have one. */
export function columnProblems(
  columns: FhirColumn[]
): Record<number, ColumnProblem> {
  const problems: Record<number, ColumnProblem> = {};
  const seen = new Set<string>();
  columns.forEach((column, index) => {
    const name = column.name.trim();
    const path = column.path.trim();
    if (!name && !path) return;
    if (!NAME.test(name)) problems[index] = 'name';
    else if (!PATH.test(path)) problems[index] = 'path';
    else if (BASE_COLUMNS.includes(name)) problems[index] = 'reserved';
    else if (seen.has(name)) problems[index] = 'duplicate';
    seen.add(name);
  });
  return problems;
}

export function isResourceType(value: string): boolean {
  return RESOURCE.test(value);
}

/** Like the backend: no whitespace, no fragment, not a whole query, no _count. */
export function isValidSearch(search: string): boolean {
  const value = search.trim();
  return (
    !/[\s#]/.test(value) && !value.startsWith('?') && !value.includes('_count=')
  );
}
