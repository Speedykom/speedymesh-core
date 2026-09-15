import React, { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Database,
  Save,
  Info,
  Check,
  Loader2,
  Plus,
  FolderOpen,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { HopUI } from '@/modules/pipeline/views/HopUI';
import { useUploadExternalFilesMutation } from '@/modules/pipeline/pipeline';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';

import {
  UploadZone,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import { getUploadErrorMessage } from '@/common/utils/uploadError';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';

type Mode = 'create' | 'existing';

interface HopPipelineEditorProps {
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onChange: (pipelineData: {
    name: string;
    path: string;
    saved: boolean;
    isNew: boolean;
  }) => void;
  errors: Record<string, string>;
  isPipelineNameChecking?: boolean;
  initialPipelineName?: string;
}

const HopPipelineEditor: React.FC<HopPipelineEditorProps> = ({
  pipelineList,
  onChange,
  errors,
  isPipelineNameChecking = false,
  initialPipelineName = '',
}) => {
  const { t } = useTranslation();

  const [mode, setMode] = useState<Mode>('create');
  const [pipelineName, setPipelineName] = useState<string>(initialPipelineName);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [nameError, setNameError] = useState<string>('');
  const [uploadOpen, setUploadOpen] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileStatuses, setFileStatuses] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>(
    {}
  );
  const [pipelineSearch, setPipelineSearch] = useState<string>('');

  const [uploadExternalFiles, { isLoading: isUploading }] =
    useUploadExternalFilesMutation();

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const pipelineReady =
    (mode === 'create' && isSaved) || (mode === 'existing' && !!pipelineName);

  const updateParent = (name: string, saved: boolean, isNew: boolean) => {
    onChange({ name, path: `/${name}.hpl`, saved, isNew });
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setPipelineName('');
    setIsSaved(false);
    setNameError('');
    setUploadOpen(false);
    updateParent('', false, next === 'create');
  };

  const handlePipelineNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value;
    setPipelineName(name);
    if (!permittedCharactersRegex.test(name)) {
      setNameError(
        t(
          'pipeline.validation.pipelineInvalidName',
          'Pipeline name cannot contain spaces or special characters'
        )
      );
    } else {
      setNameError('');
    }
    updateParent(name, false, true);
  };

  const handleConfirmPipeline = () => {
    if (!pipelineName.trim() || isSaved) return;
    if (!permittedCharactersRegex.test(pipelineName)) {
      setNameError(
        t(
          'pipeline.validation.pipelineInvalidName',
          'Pipeline name cannot contain spaces or special characters'
        )
      );
      return;
    }
    setIsSaved(true);
    updateParent(pipelineName, true, true);
  };

  const handleReset = () => {
    setPipelineName('');
    setIsSaved(false);
    setNameError('');
    setUploadOpen(false);
    updateParent('', false, true);
  };

  // ── File upload ────────────────────────────────────────────────
  const [files, setFiles] = useState<File[]>([]);
  const uploadZoneRef = useRef<UploadZoneHandle>(null);

  const clearFiles = useCallback(() => {
    setUploadError(null);
    setFiles([]);
    uploadZoneRef.current?.clear();
    setFileStatuses({});
    setUploadProgress({});
  }, []);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      setUploadError(t('hopUploadModal.validationEmpty'));
      return;
    }
    setUploadError(null);
    const newStatuses: Record<string, string> = {};
    const newProgress: Record<string, number> = {};

    // first server-supplied reason, so a rejected scan is not hidden behind the
    // generic "Upload Error" summary
    let serverError: string | null = null;
    files.forEach((f) => {
      newProgress[f.name] = 0;
    });
    setUploadProgress(newProgress);

    const interval = window.setInterval(() => {
      setUploadProgress((prev) => {
        const next = { ...prev };
        Object.keys(next).forEach((k) => {
          if (next[k] < 90)
            next[k] = Math.min(next[k] + Math.random() * 10, 90);
        });
        return next;
      });
    }, 300);

    try {
      const results = await Promise.allSettled(
        files.map(async (file) => {
          const form = new FormData();
          form.append('uploadedFile', file);
          try {
            const res: any = await uploadExternalFiles(form).unwrap();
            const ok = !['fail', 'error'].includes(
              (res?.status ?? res?.Status ?? '').toString().toLowerCase()
            );
            newStatuses[file.name] = ok ? 'success' : 'error';
            setFileStatuses((p) => ({
              ...p,
              [file.name]: newStatuses[file.name],
            }));
            setUploadProgress((p) => ({ ...p, [file.name]: 100 }));
            return ok;
          } catch (err) {
            serverError =
              serverError ??
              getUploadErrorMessage(err, t, 'hopUploadModal.uploadError');
            newStatuses[file.name] = 'error';
            setFileStatuses((p) => ({ ...p, [file.name]: 'error' }));
            return false;
          }
        })
      );
      if (!results.every((r) => r.status === 'fulfilled' && r.value === true)) {
        setUploadError(serverError ?? t('hopUploadModal.uploadError'));
      }
    } finally {
      window.clearInterval(interval);
      setFileStatuses(newStatuses);
    }
  };

  // ── Render ──────────────────────────────────────────────────────
  return (
    <div className="space-y-5" data-testid="pipeline-step">
      {/* Mode cards */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-2">
          {t('lightweightProduct.pipelineStep.nameLabel')}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              {
                id: 'create',
                Icon: Plus,
                label: t('lightweightProduct.pipelineStep.createNewPipeline'),
                sub: t('lightweightProduct.pipelineStep.description'),
              },
              {
                id: 'existing',
                Icon: FolderOpen,
                label: t('lightweightProduct.pipelineStep.useExistingPipeline'),
                sub: t('lightweightProduct.pipelineStep.selectPipeline'),
              },
            ] as const
          ).map(({ id, Icon, label, sub }) => (
            <button
              key={id}
              type="button"
              onClick={() => switchMode(id)}
              data-testid={`pipeline-toggle-${id}`}
              className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                mode === id
                  ? 'border-primary bg-primary/5'
                  : 'border-[#EBE6E8] bg-white hover:border-primary/40 hover:bg-[#FAFAFA]'
              }`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${mode === id ? 'bg-primary/15 text-primary' : 'bg-[#F3F4F6] text-[#717171]'}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${mode === id ? 'text-primary' : 'text-[#0B0B0B]'}`}
                >
                  {label}
                </p>
                <p className="text-[11px] text-[#717171] leading-4 mt-0.5 line-clamp-1">
                  {sub}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* ── Create New ── */}
        {mode === 'create' && (
          <motion.div
            key="create"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            {!isSaved ? (
              <div>
                <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
                  {t('lightweightProduct.pipelineStep.newPipelineName')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    className="flex-1"
                    value={pipelineName}
                    onChange={handlePipelineNameChange}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmPipeline();
                    }}
                    placeholder={t(
                      'lightweightProduct.pipelineStep.namePlaceholder'
                    )}
                    error={nameError || errors.pipeline || undefined}
                    trailingIcon={
                      isPipelineNameChecking && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )
                    }
                    data-testid="pipeline-name-input"
                  />
                  <Button
                    variant="primary"
                    icon={Save}
                    onClick={handleConfirmPipeline}
                    disabled={
                      !pipelineName.trim() ||
                      !!nameError ||
                      !!errors.pipeline ||
                      isPipelineNameChecking
                    }
                    className="flex-shrink-0"
                    data-testid="pipeline-save"
                  >
                    {t('lightweightProduct.pipelineStep.savePipelineButton')}
                  </Button>
                </div>
              </div>
            ) : (
              /* Saved confirmation banner */
              <div className="flex items-center gap-3 px-4 py-3 bg-primary/8 border border-primary/25 rounded-[10px]">
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                  <Check className="w-4 h-4 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-[#0B0B0B]">
                    {t('lightweightProduct.pipelineStep.savedBadge')}
                  </p>
                  <p className="text-[12px] text-[#717171] truncate">
                    {pipelineName}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={RefreshCw}
                  onClick={handleReset}
                  className="flex-shrink-0"
                >
                  {t('createProduct.edit', 'Change')}
                </Button>
              </div>
            )}
          </motion.div>
        )}

        {/* ── Use Existing ── */}
        {mode === 'existing' && (
          <motion.div
            key="existing"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
              {t('lightweightProduct.pipelineStep.selectPipeline')}{' '}
              <span className="text-red-500">*</span>
            </label>

            <div className="mb-2">
              <SearchInput
                value={pipelineSearch}
                onChange={setPipelineSearch}
                placeholder={t(
                  'lightweightProduct.pipelineStep.searchPlaceholder',
                  'Search pipelines...'
                )}
              />
            </div>

            {/* Pipeline list */}
            <div
              className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5"
              data-testid="pipeline-select"
            >
              {(() => {
                const filtered = (pipelineList?.data ?? []).filter((p) =>
                  p.name.toLowerCase().includes(pipelineSearch.toLowerCase())
                );
                if (!filtered.length) {
                  return (
                    <p className="text-[13px] text-[#717171] py-4 text-center">
                      {t(
                        'lightweightProduct.pipelineStep.noResults',
                        'No pipelines found'
                      )}
                    </p>
                  );
                }
                return filtered.map((pipeline) => {
                  const isSelected = pipelineName === pipeline.name;
                  return (
                    <button
                      key={pipeline.name}
                      type="button"
                      onClick={() => {
                        setPipelineName(pipeline.name);
                        updateParent(pipeline.name, true, false);
                      }}
                      className={`w-full text-left px-4 py-3 rounded-[8px] border transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-[#EBE6E8] hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p
                            className={`text-[13px] font-medium truncate ${isSelected ? 'text-primary' : 'text-[#0B0B0B]'}`}
                          >
                            {pipeline.name}
                          </p>
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-primary flex-shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                });
              })()}
            </div>

            {errors.pipeline && !pipelineName && (
              <p className="mt-1.5 text-[12px] text-red-500">
                {errors.pipeline}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* File upload — optional, collapsible */}
      <AnimatePresence>
        {pipelineReady && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <button
              type="button"
              onClick={() => setUploadOpen((o) => !o)}
              className="w-full flex items-center justify-between px-4 py-2.5 rounded-[8px] border border-[#EBE6E8] bg-[#FAFAFA] hover:bg-white transition-colors text-left"
            >
              <span className="text-[13px] font-medium text-[#0B0B0B]">
                {t('hopUploadModal.uploadFiles')}{' '}
                <span className="text-[11px] font-normal text-[#717171] ml-1">
                  ({t('common.optional', 'optional')})
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#717171] transition-transform duration-200 ${uploadOpen ? 'rotate-180' : ''}`}
              />
            </button>

            <AnimatePresence>
              {uploadOpen && (
                <motion.form
                  onSubmit={handleUploadSubmit}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  <div className="pt-3 space-y-3">
                    <UploadZone
                      ref={uploadZoneRef}
                      size="sm"
                      disabled={isUploading}
                      accept={{
                        'text/csv': ['.csv'],
                        'application/vnd.ms-excel': ['.xls'],
                        'application/x-ole-storage': ['.xls'],
                        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
                          ['.xlsx'],
                        'application/xml': ['.xml'],
                        'text/xml': ['.xml'],
                        'application/json': ['.json'],
                        'application/octet-stream': ['.parquet'],
                        'text/plain': ['.csv', '.xml', '.json'],
                      }}
                      validator={(file) => {
                        if (!permittedCharactersRegex.test(file.name)) {
                          return {
                            code: 'invalid-filename',
                            message: t('hopUploadModal.invalidFilenameMessage'),
                          };
                        }
                        const allowedExtensions = [
                          '.csv',
                          '.xls',
                          '.xlsx',
                          '.xml',
                          '.json',
                          '.parquet',
                        ];
                        const ext = file.name
                          .slice(file.name.lastIndexOf('.'))
                          .toLowerCase();
                        if (!allowedExtensions.includes(ext)) {
                          return {
                            code: 'file-invalid-type',
                            message: t('hopUploadModal.validationExtenstion'),
                          };
                        }
                        return null;
                      }}
                      onDropAccepted={(accepted) => setFiles(accepted)}
                      onDropRejected={(fileRejections) => {
                        const errs = fileRejections.flatMap((fr) => fr.errors);
                        if (errs.some((e) => e.code === 'invalid-filename'))
                          setUploadError(
                            t('hopUploadModal.validationFilename')
                          );
                        else if (
                          errs.some((e) => e.code === 'file-invalid-type')
                        )
                          setUploadError(
                            t('hopUploadModal.validationExtenstion')
                          );
                        else setUploadError(t('hopUploadModal.uploadError'));
                      }}
                      idleLabel={t('hopUploadModal.uploadFiles')}
                      dragActiveLabel={t('hopUploadModal.dropFilesHere')}
                      helperText={t('hopUploadModal.dragDescription')}
                      dragActiveHelperText={t('hopUploadModal.drag')}
                      footerText={t('hopUploadModal.supportedFormats')}
                      selectedFilesLabel={t('hopUploadModal.selectedFiles')}
                      fileCountLabel={t('hopUploadModal.fileCount')}
                      statusLabels={{
                        pending: t('hopUploadModal.pending'),
                        success: t('hopUploadModal.uploaded'),
                        error: t('hopUploadModal.failed'),
                      }}
                      files={files.map((file) => ({
                        file,
                        status: (fileStatuses[file.name] as any) || 'pending',
                        progress: uploadProgress[file.name],
                      }))}
                    />

                    {uploadError && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-[8px] text-[12px] text-red-700">
                        {uploadError}
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="neutral"
                        onClick={clearFiles}
                        disabled={isUploading}
                      >
                        {t('buttons.cancel')}
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={isUploading || files.length === 0}
                      >
                        {isUploading
                          ? t('hopUploadModal.uploading')
                          : t('hopUploadModal.uploadBtn')}
                      </Button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Embedded editor */}
      <AnimatePresence>
        {pipelineReady && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
              {t('lightweightProduct.pipelineStep.embeddedEditor')}
            </label>
            <div className="rounded-[8px] border border-[#EBE6E8] overflow-hidden">
              {pipelineName ? (
                <HopUI name={pipelineName} embedded />
              ) : (
                <div className="h-48 bg-[#FAFAFA] flex items-center justify-center">
                  <div className="text-center">
                    <Database className="w-10 h-10 text-[#EBE6E8] mx-auto mb-3" />
                    <p className="text-[13px] text-[#717171]">
                      {t('lightweightProduct.pipelineStep.emptyMessage')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Contextual hint */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex items-start gap-2.5 px-3 py-3 bg-primary/5 border border-primary/20 rounded-[8px]"
      >
        <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
        <p className="text-[12px] text-primary">
          {pipelineReady
            ? t('lightweightProduct.pipelineStep.savedHint')
            : t('lightweightProduct.pipelineStep.saveHint')}
        </p>
      </motion.div>
    </div>
  );
};

export default HopPipelineEditor;
