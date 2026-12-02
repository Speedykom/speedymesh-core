export const VIRUS_SCAN_UNAVAILABLE = 'virus_scan_unavailable';
export const FILE_TOO_LARGE = 'file_too_large';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export function getUploadErrorMessage(
  error: any,
  t: Translate,
  fallbackKey: string
): string {
  const data = error?.data;
  if (
    data?.code === FILE_TOO_LARGE ||
    error?.status === 413 ||
    error?.originalStatus === 413
  ) {
    // The client-side validator already shows the sized uploadFileTooLarge
    // message before the request goes out. A server 413 (Django or nginx)
    // carries no file size here, so use the parameter-free fileTooLarge text.
    return t('pipeline.upload.fileUpload.fileTooLarge');
  }
  if (data?.code === VIRUS_SCAN_UNAVAILABLE) {
    return t('pipeline.upload.fileUpload.virusScanUnavailable');
  }
  return data?.errorMessage || data?.detail || data?.message || t(fallbackKey);
}

const BYTES_PER_MB = 1048576;

// The sized "file is too large" text shown as soon as a file is picked.
// The file size is rounded UP to one decimal so a file just over the limit
// never reads as the limit itself (100.1 MB, not 100.00 MB), and both
// numbers use the user's language (150,5 Mo in French).
export function fileTooLargeMessage(
  t: Translate,
  fileSizeBytes: number,
  maxSizeBytes: number,
  language?: string
): string {
  const fileSize = Math.ceil((fileSizeBytes / BYTES_PER_MB) * 10) / 10;
  const maxSize = Math.round(maxSizeBytes / BYTES_PER_MB);
  return t('pipeline.upload.fileUpload.uploadFileTooLarge', {
    fileSize: fileSize.toLocaleString(language),
    maxSize: maxSize.toLocaleString(language),
  });
}
