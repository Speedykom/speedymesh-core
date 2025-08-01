/**
 * Validators for form fields across the application
 */

import { Property } from '@/modules/data-contract/interface';

// List of SQL reserved keywords to disallow
const SQL_RESERVED_KEYWORDS = [
  'table',
  'select',
  'where',
  'when',
  'column',
  'update',
  'delete',
  'create',
  'drop',
  'alter',
].map((keyword) => keyword.toLowerCase());

// Object & Property Name Validator
export const isValidObjectOrPropertyName = (
  name: string
): { isValid: boolean; errorMessage: string } => {
  // Check for empty or undefined name
  if (!name || name.trim() === '') {
    return { isValid: false, errorMessage: 'Name cannot be empty.' };
  }

  // Check for reserved SQL keywords
  if (SQL_RESERVED_KEYWORDS.includes(name.toLowerCase())) {
    return {
      isValid: false,
      errorMessage: `Name '${name}' is a reserved SQL keyword and cannot be used.`,
    };
  }

  // Allows only alphanumeric and underscores
  // Cannot start with number
  // No special characters or spaces
  const isValidFormat = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
  if (!isValidFormat) {
    return {
      isValid: false,
      errorMessage:
        'Name can only contain alphanumeric characters and underscores, and cannot start with a number!',
    };
  }

  return { isValid: true, errorMessage: '' };
};

export const validateDummyData = (
  dummyRow: Record<string, any>,
  properties: Property[],
  allRows: Record<string, any>[],
  rowIndex: number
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
        `Field ${prop.name} is ${
          prop.constraints?.includes('PRIMARY KEY')
            ? 'a primary key'
            : 'required'
        } but missing or empty in row ${rowIndex + 1}.`
      );
      return; // Skip type check for empty required fields
    }

    // Validate data type for non-empty values
    if (value !== undefined && value !== '' && logicalType) {
      switch (logicalType) {
        case 'STRING':
          if (typeof value !== 'string') {
            errors.push(
              `Field ${prop.name} must be a string in row ${rowIndex + 1}.`
            );
          }
          break;
        case 'INTEGER':
          if (!Number.isInteger(Number(value)) || isNaN(Number(value))) {
            errors.push(
              `Field ${prop.name} must be an integer in row ${rowIndex + 1}.`
            );
          }
          break;
        case 'BIGINT':
          if (typeof value !== 'bigint' || isNaN(Number(value))) {
            errors.push(
              `Field ${prop.name} must be a bigint in row ${rowIndex + 1}.`
            );
          }
          break;
        case 'DOUBLE':
          if (isNaN(Number(value))) {
            errors.push(
              `Field ${prop.name} must be a number in row ${rowIndex + 1}.`
            );
          }
          break;
        case 'BOOLEAN':
          if (value !== 'true' && value !== 'false') {
            errors.push(
              `Field ${prop.name} must be 'true' or 'false' in row ${rowIndex + 1}.`
            );
          }
          break;
        case 'TIMESTAMP':
        case 'DATETIME':
          if (isNaN(Date.parse(value))) {
            errors.push(
              `Field ${prop.name} must be a valid date/time in row ${rowIndex + 1}.`
            );
          }
          break;
        default:
          errors.push(
            `Unknown logical type for ${prop.name} in row ${rowIndex + 1}.`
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
          `Field ${key} must be ${
            isPrimaryKey ? 'a unique primary key' : 'unique'
          } but has duplicate value '${value}' in rows ${rows
            .map((r) => r + 1)
            .join(', ')}.`
        );
      }
    });
  });

  return { isValid: errors.length === 0, errors };
};

// COHIS Integration Validators
export const validateCohisUrl = (url: string): boolean => {
  if (!url) return false;

  const trimmed = url.trim();

  // Remove protocol if present for validation
  const urlWithoutProtocol = trimmed.replace(/^https?:\/\//, '');

  // Must have at least one dot (domain.tld) or be localhost
  if (
    !urlWithoutProtocol.includes('.') &&
    !urlWithoutProtocol.startsWith('localhost')
  ) {
    return false;
  }

  // Allow URLs with or without protocol
  // Must be: domain.tld[/path] or subdomain.domain.tld[/path] or localhost[:port][/path]
  const urlPattern =
    /^(https?:\/\/)?(([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}|localhost(:\d+)?)(\/[^\s]*)?$/;

  return urlPattern.test(trimmed);
};

export const validateCohisToken = (token: string): boolean => {
  if (!token) return false;
  // Token should be at least 8 characters and contain only alphanumeric, dots, hyphens, underscores
  return token.length >= 8 && /^[a-zA-Z0-9._-]+$/.test(token);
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
