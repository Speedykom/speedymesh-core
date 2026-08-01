import React, { useState, useCallback } from 'react';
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
  Search,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { HopUI } from '@/modules/pipeline/views/HopUI';
import { useUploadExternalFilesMutation } from '@/modules/pipeline/pipeline';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useDropzone, type FileWithPath } from 'react-dropzone';
import { getUploadErrorMessage } from '@/common/utils/uploadError';

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white';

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
  const { acceptedFiles, getRootProps, getInputProps, isDragActive, inputRef } =
    useDropzone({
      onDropRejected: (fileRejections) => {
        const errs = fileRejections.flatMap((fr) => fr.errors);
        if (errs.some((e) => e.code === 'invalid-filename'))
          setUploadError(t('hopUploadModal.validationFilename'));
        else if (errs.some((e) => e.code === 'file-invalid-type'))
          setUploadError(t('hopUploadModal.validationExtenstion'));
        else setUploadError(t('hopUploadModal.uploadError'));
      },
      onDropAccepted: () => setUploadError(null),
      validator: (file) => {
        if (!permittedCharactersRegex.test(file.name)) {
          return {
            code: 'invalid-filename',
            message: t('hopUploadModal.invalidFilenameMessage'),
          };
        }
        return null;
      },
    });

  const clearFiles = useCallback(() => {
    setUploadError(null);
    if (inputRef?.current) {
      inputRef.current.value = '' as any;
      inputRef.current.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setFileStatuses({});
    setUploadProgress({});
  }, [inputRef]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (acceptedFiles.length === 0) {
      setUploadError(t('hopUploadModal.validationEmpty'));
      return;
    }
    setUploadError(null);
    const newStatuses: Record<string, string> = {};
    const newProgress: Record<string, number> = {};
    // first server-supplied reason, so a rejected scan is not hidden behind the
    // generic "Upload Error" summary
    let serverError: string | null = null;
    acceptedFiles.forEach((f) => {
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
        acceptedFiles.map(async (file) => {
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
      if (results.every((r) => r.status === 'fulfilled' && r.value === true)) {
        toast.success(t('pipeline.upload.fileUpload.success'));
      } else {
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
                  ? 'border-[#56A09A] bg-[#56A09A]/5'
                  : 'border-[#EBE6E8] bg-white hover:border-[#56A09A]/40 hover:bg-[#FAFAFA]'
              }`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${mode === id ? 'bg-[#56A09A]/15 text-[#56A09A]' : 'bg-[#F3F4F6] text-[#717171]'}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${mode === id ? 'text-[#56A09A]' : 'text-[#0B0B0B]'}`}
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
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={pipelineName}
                      onChange={handlePipelineNameChange}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmPipeline();
                      }}
                      placeholder={t(
                        'lightweightProduct.pipelineStep.namePlaceholder'
                      )}
                      className={`${INPUT_CLS} w-full ${nameError || errors.pipeline ? 'border-red-400 focus:border-red-400 focus:ring-red-200' : ''} ${isPipelineNameChecking ? 'pr-9' : ''}`}
                      data-testid="pipeline-name-input"
                    />
                    {isPipelineNameChecking && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#717171] animate-spin" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmPipeline}
                    disabled={
                      !pipelineName.trim() ||
                      !!nameError ||
                      !!errors.pipeline ||
                      isPipelineNameChecking
                    }
                    className={`inline-flex items-center gap-1.5 px-4 h-[38px] text-[13px] font-medium rounded-[8px] flex-shrink-0 transition-colors ${
                      !pipelineName.trim() ||
                      !!nameError ||
                      !!errors.pipeline ||
                      isPipelineNameChecking
                        ? 'bg-[#EBE6E8] text-[#717171] cursor-not-allowed'
                        : 'bg-[#56A09A] text-white hover:bg-[#4a8f89]'
                    }`}
                    data-testid="pipeline-save"
                  >
                    <Save className="w-4 h-4" />
                    {t('lightweightProduct.pipelineStep.savePipelineButton')}
                  </button>
                </div>
                {(nameError || errors.pipeline) && (
                  <p className="mt-1 text-[12px] text-red-500">
                    {nameError || errors.pipeline}
                  </p>
                )}
              </div>
            ) : (
              /* Saved confirmation banner */
              <div className="flex items-center gap-3 px-4 py-3 bg-[#56A09A]/8 border border-[#56A09A]/25 rounded-[10px]">
                <div className="w-8 h-8 rounded-full bg-[#56A09A] flex items-center justify-center flex-shrink-0">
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
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-[12px] text-[#717171] hover:text-[#0B0B0B] transition-colors flex-shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('createProduct.edit', 'Change')}
                </button>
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

            {/* Search */}
            <div className="relative mb-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
              <input
                type="text"
                value={pipelineSearch}
                onChange={(e) => setPipelineSearch(e.target.value)}
                placeholder={t(
                  'lightweightProduct.pipelineStep.searchPlaceholder',
                  'Search pipelines...'
                )}
                className="w-full pl-9 pr-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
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
                          ? 'border-[#56A09A] bg-[#56A09A]/5'
                          : 'border-[#EBE6E8] hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p
                            className={`text-[13px] font-medium truncate ${isSelected ? 'text-[#56A09A]' : 'text-[#0B0B0B]'}`}
                          >
                            {pipeline.name}
                          </p>
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-[#56A09A] flex-shrink-0" />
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
                    <div
                      {...getRootProps()}
                      className={`border-2 border-dashed rounded-[8px] p-5 cursor-pointer transition-all duration-200 ${
                        isDragActive
                          ? 'border-[#56A09A] bg-[#56A09A]/5'
                          : 'border-[#EBE6E8] hover:border-[#56A09A]/50 hover:bg-[#FAFAFA]'
                      } ${isUploading ? 'pointer-events-none opacity-50' : ''}`}
                    >
                      <input {...getInputProps()} />
                      <div className="text-center">
                        <p className="text-[13px] font-medium text-[#0B0B0B] mb-1">
                          {isDragActive
                            ? t('hopUploadModal.dropFilesHere')
                            : t('hopUploadModal.uploadFiles')}
                        </p>
                        <p className="text-[12px] text-[#717171]">
                          {isDragActive
                            ? t('hopUploadModal.drag')
                            : t('hopUploadModal.dragDescription')}
                        </p>
                      </div>
                    </div>

                    {acceptedFiles.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-[13px] font-medium text-[#0B0B0B]">
                            {t('hopUploadModal.selectedFiles')}
                          </p>
                          <span className="text-[12px] text-[#717171]">
                            {acceptedFiles.length}{' '}
                            {t('hopUploadModal.fileCount')}
                          </span>
                        </div>
                        <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                          {acceptedFiles.map((file: FileWithPath) => (
                            <li
                              key={file.name}
                              className="bg-[#FAFAFA] rounded-[8px] p-3 border border-[#EBE6E8]"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3 flex-1 min-w-0">
                                  <div
                                    className="w-2 h-2 rounded-full flex-shrink-0"
                                    style={{
                                      backgroundColor:
                                        fileStatuses[file.name] === 'success'
                                          ? '#56A09A'
                                          : fileStatuses[file.name] === 'error'
                                            ? '#dc2626'
                                            : '#9ca3af',
                                    }}
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-[13px] font-medium text-[#0B0B0B] truncate">
                                      {file.name}
                                    </p>
                                    <p className="text-[11px] text-[#717171]">
                                      {(file.size / 1024).toFixed(2)} KB
                                    </p>
                                  </div>
                                </div>
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${fileStatuses[file.name] === 'success' ? 'bg-[#56A09A]/10 text-[#56A09A]' : fileStatuses[file.name] === 'error' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-[#717171]'}`}
                                >
                                  {fileStatuses[file.name] === 'success'
                                    ? t('hopUploadModal.uploaded')
                                    : fileStatuses[file.name] === 'error'
                                      ? t('hopUploadModal.failed')
                                      : t('hopUploadModal.pending')}
                                </span>
                              </div>
                              {uploadProgress[file.name] !== undefined && (
                                <div className="mt-2">
                                  <div className="flex justify-between text-[11px] text-[#717171] mb-1">
                                    <span>{t('hopUploadModal.uploading')}</span>
                                    <span>
                                      {Math.round(uploadProgress[file.name])}%
                                    </span>
                                  </div>
                                  <div className="w-full bg-[#EBE6E8] rounded-full h-1.5">
                                    <div
                                      className="bg-[#56A09A] h-1.5 rounded-full transition-all duration-300 ease-out"
                                      style={{
                                        width: `${uploadProgress[file.name]}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {uploadError && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-[8px] text-[12px] text-red-700">
                        {uploadError}
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={clearFiles}
                        disabled={isUploading}
                        className="px-4 py-2 text-[13px] font-medium text-[#717171] bg-white border border-[#EBE6E8] rounded-[8px] hover:border-[#0B0B0B]/20 transition-colors disabled:opacity-50"
                      >
                        {t('hopUploadModal.cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={isUploading || acceptedFiles.length === 0}
                        className={`px-5 py-2 text-[13px] font-medium rounded-[8px] transition-colors ${isUploading || acceptedFiles.length === 0 ? 'bg-[#EBE6E8] text-[#717171] cursor-not-allowed' : 'bg-[#56A09A] text-white hover:bg-[#4a8f89]'}`}
                      >
                        {isUploading
                          ? t('hopUploadModal.uploading')
                          : t('hopUploadModal.uploadBtn')}
                      </button>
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
        className="flex items-start gap-2.5 px-3 py-3 bg-[#56A09A]/5 border border-[#56A09A]/20 rounded-[8px]"
      >
        <Info className="w-4 h-4 text-[#56A09A] flex-shrink-0 mt-0.5" />
        <p className="text-[12px] text-[#56A09A]">
          {pipelineReady
            ? t('lightweightProduct.pipelineStep.savedHint')
            : t('lightweightProduct.pipelineStep.saveHint')}
        </p>
      </motion.div>
    </div>
  );
};

export default HopPipelineEditor;
