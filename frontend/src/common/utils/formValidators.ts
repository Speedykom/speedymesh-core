/**
 * Validators for form fields across the application
 */

import { Property } from '@/modules/data-contract/interface';
import { TFunction } from 'i18next';

export const isValidEmail = (email: string): boolean =>
  /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email);

// List of SQL reserved keywords to disallow
const SQL_RESERVED_KEYWORDS = new Set(
  [
    'all',
    'analyse',
    'analyze',
    'and',
    'any',
    'array',
    'asymmetric',
    'as',
    'asc',
    'both',
    'case',
    'cast',
    'check',
    'collate',
    'column',
    'constraint',
    'create',
    'cross',
    'default',
    'deferrable',
    'desc',
    'describe',
    'distinct',
    'do',
    'else',
    'end',
    'except',
    'false',
    'fetch',
    'for',
    'foreign',
    'from',
    'group',
    'having',
    'in',
    'initially',
    'intersect',
    'into',
    'is',
    'join',
    'lateral',
    'leading',
    'limit',
    'like',
    'load',
    'local',
    'match',
    'materialized',
    'not',
    'null',
    'offset',
    'on',
    'only',
    'or',
    'order',
    'pivot',
    'pivot_longer',
    'pivot_wider',
    'placing',
    'primary',
    'qualify',
    'references',
    'returning',
    'restrict',
    'select',
    'setof',
    'similar',
    'some',
    'symmetric',
    'table',
    'then',
    'to',
    'trailing',
    'true',
    'unpivot',
    'union',
    'unique',
    'using',
    'vary',
    'variadic',
    'when',
    'where',
    'window',
    'with',
    'anti',
    'asof',
    'at',
    'authorization',
    'binary',
    'collation',
    'columns',
    'concurrently',
    'cross',
    'freeze',
    'full',
    'generated',
    'glob',
    'ilike',
    'inner',
    'isnull',
    'join',
    'left',
    'like',
    'map',
    'natural',
    'notnull',
    'outer',
    'overlaps',
    'positional',
    'right',
    'semi',
    'similar',
    'struct',
    'tablesample',
    'try_cast',
    'unpack',
    'verbose',
  ].map((keyword) => keyword.toLowerCase())
);

// Base empty check
const checkEmptyName = (name: string, t: TFunction) => {
  if (!name?.trim()) {
    return {
      isValid: false,
      errorMessage: t('dataContract.addDataContract.formValidation.nameEmpty'),
    };
  }
  return { isValid: true, errorMessage: '' };
};

const MAX_CONTRACT_NAME_LENGTH = 150;

// Validate identifier format (base checks)
export const isValidIdentifier = (name: string, t: TFunction) => {
  const emptyCheck = checkEmptyName(name, t);
  if (!emptyCheck.isValid) return emptyCheck;

  if (name.length > MAX_CONTRACT_NAME_LENGTH) {
    return {
      isValid: false,
      errorMessage: t(
        'dataContract.addDataContract.formValidation.nameTooLong',
        { max: MAX_CONTRACT_NAME_LENGTH }
      ),
    };
  }

  // Allows only letters, numbers, underscores, dashes; cannot start with number, No special characters, No spaces
  const isValidFormat = /^[A-Za-z_][A-Za-z0-9_-]*$/.test(name);
  if (!isValidFormat) {
    return {
      isValid: false,
      errorMessage: t(
        'dataContract.addDataContract.formValidation.invalidIdentifier'
      ),
    };
  }

  return { isValid: true, errorMessage: '' };
};

// Object & Property Name Validator
export const isValidObjectOrPropertyName = (name: string, t: TFunction) => {
  const emptyCheck = checkEmptyName(name, t);
  if (!emptyCheck.isValid) return emptyCheck;

  // Allows only letters, numbers, underscores; cannot start with number, No special characters, No spaces, No dashes
  const isValidFormat = /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
  if (!isValidFormat) {
    return {
      isValid: false,
      errorMessage: t(
        'dataContract.addDataContract.formValidation.invalidObjectOrPropertyName'
      ),
    };
  }

  // Check for reserved SQL keywords
  if (SQL_RESERVED_KEYWORDS.has(name.toLowerCase())) {
    return {
      isValid: false,
      errorMessage: t(
        'dataContract.addDataContract.formValidation.reservedKeyword',
        { name }
      ),
    };
  }

  return { isValid: true, errorMessage: '' };
};

export const validateDummyData = (
  dummyRow: Record<string, any>,
  properties: Property[],
  allRows: Record<string, any>[],
  rowIndex: number,
  t: TFunction
): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];

  // Validate per-row constraints (required and type checks)
  properties.forEach((prop) => {
    const value = dummyRow[prop.name];
    const isRequired =
      prop.constraints?.includes('REQUIRED') ||
      prop.constraints?.includes('PRIMARY KEY');
    const logicalType = prop.logicalType?.toUpperCase();

    // Check if field is required (REQUIRED or PRIMARY KEY)
    if (isRequired && (value === undefined || value === '')) {
      errors.push(
        t(
          prop.constraints?.includes('PRIMARY KEY')
            ? 'dataContract.addDataContract.formValidation.primaryKeyMissing'
            : 'dataContract.addDataContract.formValidation.requiredFieldMissing',
          { fieldName: prop.name, rowIndex: rowIndex + 1 }
        )
      );
      return; // Skip type check for empty required fields
    }

    // Validate data type for non-empty values
    if (value !== undefined && value !== '' && logicalType) {
      switch (logicalType) {
        case 'STRING':
          if (typeof value !== 'string') {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidString', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        case 'INTEGER':
          if (!Number.isInteger(Number(value)) || isNaN(Number(value))) {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidInteger', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        case 'BIGINT':
          if (typeof value !== 'bigint' && isNaN(Number(value))) {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidBigInt', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        case 'DOUBLE':
          if (isNaN(Number(value))) {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidDouble', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        case 'BOOLEAN':
          if (value !== 'true' && value !== 'false') {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidBoolean', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        case 'TIMESTAMP':
        case 'DATETIME':
          if (isNaN(Date.parse(value))) {
            errors.push(
              t('dataContract.addDataContract.formValidation.invalidDateTime', {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              })
            );
          }
          break;
        default:
          errors.push(
            t(
              'dataContract.addDataContract.formValidation.unknownLogicalType',
              {
                fieldName: prop.name,
                rowIndex: rowIndex + 1,
              }
            )
          );
      }
    }
  });

  const uniqueValues: { [key: string]: Map<string, number[]> } = {};
  properties.forEach((prop) => {
    if (
      prop.constraints?.includes('UNIQUE') ||
      prop.constraints?.includes('PRIMARY KEY')
    ) {
      uniqueValues[prop.name] = new Map<string, number[]>();
      allRows.forEach((row, idx) => {
        const value = row[prop.name];
        if (value !== undefined && value !== '') {
          // Use case-sensitive comparison for all types
          const normalizedValue = String(value);
          const existingRows =
            uniqueValues[prop.name].get(normalizedValue) || [];
          uniqueValues[prop.name].set(normalizedValue, [...existingRows, idx]);
        }
      });
    }
  });

  // Add uniqueness errors
  Object.keys(uniqueValues).forEach((key) => {
    const valueMap = uniqueValues[key];
    valueMap.forEach((rows, value) => {
      if (rows.length > 1) {
        const isPrimaryKey = properties
          .find((prop) => prop.name === key)
          ?.constraints?.includes('PRIMARY KEY');
        errors.push(
          t(
            isPrimaryKey
              ? 'dataContract.addDataContract.formValidation.primaryKeyConstraintViolation'
              : 'dataContract.addDataContract.formValidation.uniqueConstraintViolation',
            {
              fieldName: key,
              value,
              rows: rows.map((r) => r + 1).join(', '),
            }
          )
        );
      }
    });
  });

  return { isValid: errors.length === 0, errors };
};

// COHIS Integration Validators
export const validateCohisUrl = (
  url: string,
  t: TFunction
): { isValid: boolean; error?: string } => {
  const errorMsg = t(
    'dataContract.addDataContract.formValidation.invalidCohisUrl'
  );

  const trimmed = url.trim();

  if (!trimmed) {
    return {
      isValid: false,
      error: errorMsg,
    };
  }
  // Remove protocol if present for validation
  const urlWithoutProtocol = trimmed.replace(/^https?:\/\//, '');

  // Must have at least one dot (domain.tld) or be localhost
  if (
    !urlWithoutProtocol.includes('.') &&
    !/^localhost(:\d+)?/.test(urlWithoutProtocol)
  ) {
    return {
      isValid: false,
      error: errorMsg,
    };
  }

  // Allow URLs with or without protocol
  // Must be: domain.tld[/path] or subdomain.domain.tld[/path] or localhost[:port][/path]
  const urlPattern =
    /^(https?:\/\/)?(([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}|localhost(:\d+)?)(\/[^\s]*)?$/;

  if (!urlPattern.test(trimmed)) {
    return {
      isValid: false,
      error: errorMsg,
    };
  }

  return { isValid: true };
};

export const validateCohisToken = (
  token: string,
  t: TFunction
): { isValid: boolean; error?: string } => {
  // Token should be at least 8 characters and contain only alphanumeric, dots, hyphens, underscores
  const isEmpty = !token;
  const isInvalidFormat = token.length < 8 || !/^[a-zA-Z0-9._-]+$/.test(token);

  if (isEmpty || isInvalidFormat) {
    return {
      isValid: false,
      error: t('dataContract.addDataContract.formValidation.invalidCohisToken'),
    };
  }

  return { isValid: true };
};

export const normalizeUrl = (url: string): string => {
  if (!url) return '';

  const trimmed = url.trim();

  // If it already has a protocol, return as is
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // Default to https for security
  return `https://${trimmed}`;
};
