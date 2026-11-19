import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  XCircle,
  Loader2,
} from 'lucide-react';

export type UploadZoneFileStatus =
  | 'pending'
  | 'uploading'
  | 'success'
  | 'error';

export interface UploadZoneFile {
  file: File;
  status?: UploadZoneFileStatus;
  progress?: number; // 0-100, shown only when status === 'uploading'
}

export interface UploadZoneHandle {
  clear: () => void;
}

export interface UploadZoneProps {
  // dropzone behavior — passthrough to react-dropzone
  accept?: Record<string, string[]>;
  maxFiles?: number;
  maxSize?: number;
  disabled?: boolean;
  validator?: (file: File) => { code: string; message: string } | null;
  onDropAccepted?: (files: File[]) => void;
  onDropRejected?: (fileRejections: FileRejection[]) => void;

  // file list — caller owns the actual state, this only renders it
  files?: UploadZoneFile[];
  onRemoveFile?: (file: File) => void;
  /** Accessible name for the per-file remove control. */
  removeFileLabel?: string;
  formatFileSize?: (bytes: number) => string;

  // copy — every string is caller-supplied, component owns no business text
  idleLabel: string;
  dragActiveLabel: string;
  helperText?: string;
  dragActiveHelperText?: string;
  actionLabel?: string;
  footerText?: string;
  statusLabels?: Partial<Record<UploadZoneFileStatus, string>>;
  selectedFilesLabel?: string;
  fileCountLabel?: string;

  error?: string | null;
  icon?: ReactNode;
  size?: 'sm' | 'md';
  className?: string;
}

const defaultFormatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

export const UploadZone = forwardRef<UploadZoneHandle, UploadZoneProps>(
  function UploadZone(
    {
      accept,
      maxFiles,
      maxSize,
      disabled,
      validator,
      onDropAccepted,
      onDropRejected,
      files = [],
      onRemoveFile,
      removeFileLabel,
      formatFileSize = defaultFormatFileSize,
      idleLabel,
      dragActiveLabel,
      helperText,
      dragActiveHelperText,
      actionLabel,
      footerText,
      statusLabels,
      selectedFilesLabel,
      fileCountLabel,
      error,
      icon,
      size = 'md',
      className = '',
    },
    ref
  ) {
    const { t } = useTranslation();
    const { getRootProps, getInputProps, isDragActive, inputRef } = useDropzone(
      {
        accept,
        maxFiles,
        maxSize,
        disabled,
        validator,
        onDropAccepted,
        onDropRejected,
      }
    );

    useImperativeHandle(ref, () => ({
      clear: () => {
        if (inputRef.current) {
          inputRef.current.value = '';
          inputRef.current.dispatchEvent(
            new Event('change', { bubbles: true })
          );
        }
      },
    }));

    const padding = size === 'sm' ? 'p-5' : 'p-8';

    return (
      <div className={className}>
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-[10px] ${padding} cursor-pointer transition-all duration-200 ${
            isDragActive
              ? 'border-primary bg-primary/5'
              : 'border-gray-300 hover:border-primary/50 hover:bg-gray-50'
          } ${disabled ? 'pointer-events-none opacity-50' : ''}`}
        >
          <input {...getInputProps()} />
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
              {icon ?? (
                <UploadCloud
                  className={`w-6 h-6 ${isDragActive ? 'text-primary' : 'text-primary/70'}`}
                />
              )}
            </div>
            <div className="flex flex-col items-center gap-1">
              <p className="text-[14px] text-gray-900">
                {isDragActive ? dragActiveLabel : idleLabel}
              </p>
              {(helperText || dragActiveHelperText) && (
                <p className="text-[12px] text-gray-500">
                  {isDragActive
                    ? (dragActiveHelperText ?? helperText)
                    : helperText}
                </p>
              )}
            </div>
            {actionLabel && (
              <span className="inline-flex items-center px-4 py-2 bg-primary text-white text-[13px] font-medium rounded-[8px] hover:bg-primary-hover transition-colors">
                {actionLabel}
              </span>
            )}
            {footerText && (
              <p className="text-[11px] text-gray-400 mt-1">{footerText}</p>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-[10px] text-[12px] text-red-700 break-all">
            {error}
          </div>
        )}

        {files.length > 0 && (
          <div className="mt-3">
            {(selectedFilesLabel || fileCountLabel) && (
              <div className="flex items-center justify-between mb-2">
                {selectedFilesLabel && (
                  <p className="text-[13px] font-medium text-gray-900">
                    {selectedFilesLabel}
                  </p>
                )}
                {fileCountLabel && (
                  <span className="text-[12px] text-gray-500">
                    {files.length} {fileCountLabel}
                  </span>
                )}
              </div>
            )}
            <ul className="space-y-1.5 max-h-48 overflow-y-auto">
              {files.map(({ file, status = 'pending', progress }) => (
                <li
                  key={`${file.name}-${file.size}-${file.lastModified}`}
                  className="bg-gray-50 rounded-[8px] p-3 border border-gray-200"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <StatusIcon status={status} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-gray-900 truncate">
                          {file.name}
                        </p>
                        <p className="text-[12px] text-gray-500">
                          {formatFileSize(file.size)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {statusLabels?.[status] && (
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${statusBadgeClass(status)}`}
                        >
                          {statusLabels[status]}
                        </span>
                      )}
                      {onRemoveFile && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={XCircle}
                          onClick={() => onRemoveFile(file)}
                          aria-label={removeFileLabel ?? t('shared.removeFile')}
                        />
                      )}
                    </div>
                  </div>
                  {status === 'uploading' && typeof progress === 'number' && (
                    <div className="mt-2">
                      <div className="w-full bg-gray-200 rounded-full h-1.5">
                        <div
                          className="bg-primary h-1.5 rounded-full transition-all duration-300 ease-out"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }
);

function StatusIcon({ status }: { status: UploadZoneFileStatus }) {
  switch (status) {
    case 'success':
      return <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />;
    case 'error':
      return <XCircle className="w-5 h-5 text-red-500 shrink-0" />;
    case 'uploading':
      return <Loader2 className="w-5 h-5 text-primary animate-spin shrink-0" />;
    default:
      return <FileText className="w-5 h-5 text-gray-400 shrink-0" />;
  }
}

function statusBadgeClass(status: UploadZoneFileStatus) {
  switch (status) {
    case 'success':
      return 'bg-primary/10 text-primary';
    case 'error':
      return 'bg-red-100 text-red-700';
    case 'uploading':
      return 'bg-primary/10 text-primary';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}
