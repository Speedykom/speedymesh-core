/**
 * Validators for form fields across the application
 */

// Object & Property Name Validator
export const isValidObjectOrPropertyName = (name: string): boolean => {
  // Allows only alphanumeric and underscores
  // Cannot start with number
  // No special characters or spaces
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
};
