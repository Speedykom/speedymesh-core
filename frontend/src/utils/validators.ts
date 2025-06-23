/**
 * Comprehensive URL validator that handles various edge cases
 * for non-technical users including unconventional domains
 */
export const validateCohisUrl = (url: string): boolean => {
  if (!url || url.trim() === '') {
    return false;
  }

  let urlToTest = url.trim();

  // If no protocol is provided, assume https
  if (!urlToTest.match(/^https?:\/\//)) {
    urlToTest = `https://${urlToTest}`;
  }

  try {
    const urlObj = new URL(urlToTest);

    // Check if hostname exists and is not just a protocol
    if (!urlObj.hostname || urlObj.hostname === '') {
      return false;
    }

    // More strict validation for COHIS endpoints
    // Must be a proper domain with at least one dot (except localhost)
    // or a valid IP address
    const isLocalhost = urlObj.hostname === 'localhost';
    const isValidIP = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(
      urlObj.hostname
    );
    const isValidDomain =
      urlObj.hostname.includes('.') &&
      urlObj.hostname.split('.').length >= 2 &&
      /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
        urlObj.hostname
      );

    if (!isLocalhost && !isValidIP && !isValidDomain) {
      return false;
    }

    // Ensure valid protocol
    if (!['http:', 'https:'].includes(urlObj.protocol)) {
      return false;
    }

    // Additional checks for common API patterns
    const validPath =
      urlObj.pathname === '/' || urlObj.pathname.startsWith('/');

    return validPath;
  } catch {
    return false;
  }
};

/**
 * Normalizes a URL by adding protocol if missing
 */
export const normalizeUrl = (url: string): string => {
  if (!url || url.trim() === '') {
    return url;
  }

  let normalizedUrl = url.trim();

  // Add https if no protocol is specified
  if (!normalizedUrl.match(/^https?:\/\//)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

  return normalizedUrl;
};

/**
 * Validates COHIS token format
 * More lenient validation for various token formats
 */
export const validateCohisToken = (token: string): boolean => {
  if (!token || token.trim() === '') {
    return false;
  }

  const trimmedToken = token.trim();

  // Token should be at least 8 characters and contain alphanumeric characters
  // Allow common token formats including hyphens, underscores, and dots
  const tokenPattern = /^[a-zA-Z0-9._-]{8,}$/;

  return tokenPattern.test(trimmedToken) && trimmedToken.length >= 8;
};

/**
 * Gets user-friendly error message for URL validation
 */
export const getUrlValidationError = (url: string): string => {
  if (!url || url.trim() === '') {
    return 'cohisIntegration.validation.endpointRequired';
  }

  if (!validateCohisUrl(url)) {
    return 'cohisIntegration.validation.invalidUrl';
  }

  return '';
};

/**
 * Gets user-friendly error message for token validation
 */
export const getTokenValidationError = (token: string): string => {
  if (!token || token.trim() === '') {
    return 'cohisIntegration.validation.tokenRequired';
  }

  if (!validateCohisToken(token)) {
    return 'cohisIntegration.validation.invalidToken';
  }

  return '';
};
