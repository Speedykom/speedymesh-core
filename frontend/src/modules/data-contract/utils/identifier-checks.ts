// The standard identifier checks a contract carries for a conformity badge:
// DHIS2 UIDs and ISO periods, FHIR ids. Each is a SQL rule like the other
// quality templates, marked with its check in speedymesh.template, which is
// how data_product/conformity.py recognises it (IDENTIFIER_CHECKS there).
// Kept independent of application imports.

import type { Property, QualityCheck } from '../interface';

export type IdentifierStandard = 'dhis2' | 'fhir';

interface IdentifierCheck {
  column: string;
  check: string;
  name: string;
  description: string;
  pattern: string;
}

// The marker properties of quality-templates.ts.
const RULE_ID_PROPERTY = 'speedymesh.ruleId';
const TEMPLATE_PROPERTY = 'speedymesh.template';
const DIMENSION_PROPERTY = 'speedymesh.dimension';

const DHIS2_UID = '[A-Za-z][A-Za-z0-9]{10}';
// Every DHIS2 ISO period type: yearly, monthly, daily, bi-monthly, quarterly,
// six-monthly, weekly and financial-year periods.
const DHIS2_PERIOD =
  '[0-9]{4}([0-9]{2}|[0-9]{4}|[0-9]{2}B|Q[1-4]|NovQ[1-4]|S[12]|AprilS[12]|NovS[12]|W[0-9]{1,2}|(Wed|Thu|Sat|Sun)W[0-9]{1,2}|BiW[0-9]{1,2}|April|July|Sep|Oct|Nov)?';
const FHIR_ID = '[A-Za-z0-9.-]{1,64}';
const FHIR_RESOURCE_TYPE = '[A-Z][A-Za-z]+';

export const IDENTIFIER_CHECKS: Record<IdentifierStandard, IdentifierCheck[]> =
  {
    dhis2: [
      {
        column: 'data_id',
        check: 'dhis2-uid',
        name: 'DHIS2 data element UID',
        description: 'Every value is a DHIS2 UID (11 characters).',
        pattern: DHIS2_UID,
      },
      {
        column: 'orgunit_id',
        check: 'dhis2-uid',
        name: 'DHIS2 org unit UID',
        description: 'Every value is a DHIS2 UID (11 characters).',
        pattern: DHIS2_UID,
      },
      {
        column: 'period',
        check: 'dhis2-period',
        name: 'DHIS2 ISO period',
        description: 'Every value is a DHIS2 ISO period, such as 202601.',
        pattern: DHIS2_PERIOD,
      },
    ],
    fhir: [
      {
        column: 'id',
        check: 'fhir-id',
        name: 'FHIR resource id',
        description: 'Every value is a FHIR id.',
        pattern: FHIR_ID,
      },
      {
        column: 'resource_type',
        check: 'fhir-resource-type',
        name: 'FHIR resource type',
        description: 'Every value is a FHIR resource type, such as Patient.',
        pattern: FHIR_RESOURCE_TYPE,
      },
    ],
  };

const checkOf = (rule: QualityCheck) =>
  rule.customProperties?.find((item) => item.property === TEMPLATE_PROPERTY)
    ?.value;

const has = (property: Property | undefined, check: string) =>
  !!property?.quality?.some((rule) => checkOf(rule) === check);

/** Whether every identifier check of ``standard`` is in ``properties``. */
export const hasIdentifierChecks = (
  properties: Property[],
  standard: IdentifierStandard
) =>
  IDENTIFIER_CHECKS[standard].every(({ column, check }) =>
    has(
      properties.find((property) => property.name === column),
      check
    )
  );

const rule = (
  { column, check, name, description, pattern }: IdentifierCheck,
  ruleId: string
): QualityCheck => ({
  name,
  description,
  level: 'Property',
  property: column,
  type: 'SQL',
  query: `SELECT COUNT(*) FROM {table} WHERE {column} IS NULL OR NOT regexp_full_match(CAST({column} AS VARCHAR), '${pattern}')`,
  constraints: [{ operator: 'mustBe', value: 0 }],
  dimension: 'conformity',
  customProperties: [
    { property: RULE_ID_PROPERTY, value: ruleId },
    { property: TEMPLATE_PROPERTY, value: check },
    { property: DIMENSION_PROPERTY, value: 'validity' },
  ],
});

/** ``properties`` with the identifier checks of ``standard`` added: a column
 * the contract lacks is added as a required string, and a check already
 * there is kept as it is. */
export const addIdentifierChecks = (
  properties: Property[],
  standard: IdentifierStandard,
  newRuleId: () => string
): Property[] => {
  const result = properties.map((property) => ({
    ...property,
    quality: [...(property.quality ?? [])],
  }));
  for (const identifier of IDENTIFIER_CHECKS[standard]) {
    let property = result.find((p) => p.name === identifier.column);
    if (!property) {
      property = {
        name: identifier.column,
        logicalType: 'string',
        constraints: ['REQUIRED'],
        quality: [],
      };
      result.push(property);
    }
    if (!has(property, identifier.check)) {
      property.quality = [
        ...(property.quality ?? []),
        rule(identifier, newRuleId()),
      ];
    }
  }
  return result;
};
