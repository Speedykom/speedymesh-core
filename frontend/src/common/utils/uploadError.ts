export const VIRUS_SCAN_UNAVAILABLE = 'virus_scan_unavailable';

type Translate = (key: string) => string;

export function getUploadErrorMessage(
  error: any,
  t: Translate,
  fallbackKey: string
): string {
  const data = error?.data;
  if (data?.code === VIRUS_SCAN_UNAVAILABLE) {
    return t('pipeline.upload.fileUpload.virusScanUnavailable');
  }
  return data?.errorMessage || data?.detail || data?.message || t(fallbackKey);
}
