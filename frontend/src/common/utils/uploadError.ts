export const VIRUS_SCAN_UNAVAILABLE = 'virus_scan_unavailable';
export const FILE_TOO_LARGE = 'file_too_large';

type Translate = (key: string) => string;

export function getUploadErrorMessage(
  error: any,
  t: Translate,
  fallbackKey: string
): string {
  const data = error?.data;
  if (data?.code === FILE_TOO_LARGE || error?.status === 413) {
    return t('pipeline.upload.fileUpload.fileTooLarge');
  }
  if (data?.code === VIRUS_SCAN_UNAVAILABLE) {
    return t('pipeline.upload.fileUpload.virusScanUnavailable');
  }
  return data?.errorMessage || data?.detail || data?.message || t(fallbackKey);
}
