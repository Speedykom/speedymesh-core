import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Copy,
  Check,
  Clock,
  Share2,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  useGetDataProductExposuresQuery,
  useCreateExposureMutation,
  useRevokeExposureMutation,
} from '@/modules/data-product/data-product';
import { useTranslation } from 'react-i18next';

interface ShareDataProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataProduct: {
    id: string;
    name: string;
    description?: string;
    access_type: string;
  };
  buttonRef?: React.RefObject<HTMLButtonElement>;
  ownerId?: string;
  dataProductId?: string;
}

export default function ShareDataProductModal({
  isOpen,
  onClose,
  dataProduct,
  buttonRef,
  ownerId,
  dataProductId,
}: ShareDataProductModalProps) {
  const { t } = useTranslation();
  const [selectedDuration, setSelectedDuration] = useState('24h');
  const [exposureName, setExposureName] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const {
    data: exposures = [],
    isLoading: isLoadingExposures,
    refetch: refetchExposures,
  } = useGetDataProductExposuresQuery(dataProduct.id, {
    skip: !isOpen,
  });

  const [createExposure, { isLoading: isCreatingExposure }] =
    useCreateExposureMutation();
  const [revokeExposure, { isLoading: isRevokingExposure }] =
    useRevokeExposureMutation();

  const durations = [
    { value: '30m', label: t('dataProduct.share.durations.30m') },
    { value: '24h', label: t('dataProduct.share.durations.24h') },
    { value: '1w', label: t('dataProduct.share.durations.1w') },
    { value: 'forever', label: t('dataProduct.share.durations.forever') },
  ];

  const existingExposure = exposures[0] || null;
  const hasExistingExposure = !!existingExposure;
  const shareUrl = existingExposure
    ? `${window.location.origin}/shared/${existingExposure.token_value}`
    : '';

  useEffect(() => {
    if (isOpen) {
      if (!ownerId || !dataProductId) {
        setError(t('dataProduct.share.missingInfo'));
        return;
      }
      setExposureName(
        `${dataProduct.name} - ${t('dataProduct.share.defaultExposureName')}`
      );
      setError(null);
      setCopied(false);
    }
  }, [isOpen, dataProduct.name, ownerId, dataProductId, t]);

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError(t('dataProduct.share.copyFailed'));
    }
  };

  const parseApiError = (err: any) => {
    // Handle the specific "no parquet file yet" case that comes back as a
    // 404 with body {"error": "no files found"} — that's the backend saying
    // the product has been declared but the pipeline hasn't produced data
    // yet. Give the user a clear "run the pipeline first" message instead
    // of a bare 404 that looks like the endpoint is missing.
    const rawError = err?.data?.error;
    if (
      err?.status === 404 &&
      typeof rawError === 'string' &&
      rawError.toLowerCase().includes('no files found')
    ) {
      return t('dataProduct.share.noDataYet');
    }

    if (err?.data) {
      // Field-specific validation errors: { field: ["msg1", "msg2"], ... }
      if (typeof err.data === 'object') {
        const errorMessages: string[] = [];
        for (const [field, messages] of Object.entries(err.data)) {
          if (Array.isArray(messages)) {
            errorMessages.push(`${field}: ${messages.join(', ')}`);
          }
        }
        if (errorMessages.length > 0) return errorMessages.join('; ');
      }
      // Plain string bodies from Django views: { error: "msg" } / { detail: "msg" } / { message: "msg" }
      return (
        err.data.error ||
        err.data.detail ||
        err.data.message ||
        t('dataProduct.share.genericError')
      );
    }
    return err?.message || t('dataProduct.share.genericError');
  };

  const handleCreateExposure = async () => {
    if (!exposureName.trim()) {
      setError(t('dataProduct.share.enterExposureName'));
      return;
    }

    try {
      setError(null);
      await createExposure({
        dataProductId: dataProduct.id,
        request: {
          exposure_name: exposureName.trim(),
          duration: selectedDuration,
          owner_id: ownerId || '',
          data_product_id: dataProduct.id,
        },
      }).unwrap();
      await refetchExposures();
    } catch (err: any) {
      setError(parseApiError(err));
    }
  };

  const handleRevokeExposure = async () => {
    if (!existingExposure) return;

    try {
      setError(null);
      await revokeExposure(existingExposure.token_value).unwrap();
      await refetchExposures();
    } catch (err: any) {
      setError(parseApiError(err));
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString();
  };

  const isExpired = existingExposure?.is_expired || false;
  const isActive = existingExposure?.is_active && !isExpired;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        popupRef.current &&
        !popupRef.current.contains(event.target as Node) &&
        buttonRef?.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose, buttonRef]);

  const getDurationDescription = (duration: string) => {
    return t(`ShareDataProducts.durationDescriptions.${duration}`, '');
  };

  const getStatusLabel = (isActive: boolean, isExpired: boolean) => {
    if (isActive) return t('dataProduct.share.status.active');
    if (isExpired) return t('dataProduct.share.status.expired');
    return t('dataProduct.share.status.inactive');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={popupRef}
          initial={{ opacity: 0, scale: 0.95, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -10 }}
          transition={{ duration: 0.15 }}
          className="absolute right-0 top-full mt-2 w-96 bg-white rounded-xl shadow-2xl border border-gray-200 z-50"
          style={{ transformOrigin: 'top right' }}
        >
          <div className="absolute -top-2 right-4 w-4 h-4 bg-white border-l border-t border-gray-200 transform rotate-45"></div>

          <div className="flex items-center justify-between p-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-gray-600" />
              <h3 className="font-medium text-gray-900 text-sm">
                {t('dataProduct.share.title')}
              </h3>
            </div>
            <button
              onClick={onClose}
              className="p-1 hover:bg-gray-100 rounded transition-colors"
            >
              <X className="h-4 w-4 text-gray-400" />
            </button>
          </div>

          <div className="p-4 space-y-4">
            <div>
              <div className="text-sm font-medium text-gray-900 mb-1">
                {dataProduct.name}
              </div>
              <span className="inline-block text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded font-medium uppercase">
                {dataProduct.access_type}
              </span>
            </div>

            {(!ownerId || !dataProductId) && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-yellow-500 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-yellow-700">
                  {t('dataProduct.share.missingInfo')}
                </p>
              </div>
            )}

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-red-700">{error}</p>
              </div>
            )}

            {isLoadingExposures && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
                <span className="ml-2 text-sm text-gray-600">
                  {t('dataProduct.share.loadingExposures')}
                </span>
              </div>
            )}

            {!isLoadingExposures && hasExistingExposure && (
              <div className="space-y-4">
                <div className="bg-gray-50 rounded-lg p-4 border">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-medium text-gray-900">
                      {t('dataProduct.share.currentExposure')}
                    </h4>
                    <div className="flex items-center gap-2">
                      {isActive ? (
                        <span className="inline-block text-xs px-2 py-1 bg-green-100 text-green-700 rounded font-medium">
                          {getStatusLabel(isActive, isExpired)}
                        </span>
                      ) : (
                        <span className="inline-block text-xs px-2 py-1 bg-red-100 text-red-700 rounded font-medium">
                          {getStatusLabel(isActive, isExpired)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2 text-xs text-gray-600">
                    <div>
                      <strong>{t('dataProduct.share.details.name')}</strong>{' '}
                      {existingExposure.exposure_name}
                    </div>
                    <div>
                      <strong>{t('dataProduct.share.details.duration')}</strong>{' '}
                      {existingExposure.duration}
                    </div>
                    <div>
                      <strong>{t('dataProduct.share.details.created')}</strong>{' '}
                      {formatDate(existingExposure.created_at)}
                    </div>
                    <div>
                      <strong>{t('dataProduct.share.details.expires')}</strong>{' '}
                      {formatDate(existingExposure.expires_at)}
                    </div>
                    <div>
                      <strong>{t('dataProduct.share.details.file')}</strong>{' '}
                      {existingExposure.file_name} (
                      {(existingExposure.file_size / 1024).toFixed(1)} KB)
                    </div>
                  </div>
                </div>

                {isActive && (
                  <div>
                    <div className="text-sm font-medium text-gray-900 mb-2">
                      {t('dataProduct.share.shareUrl')}
                    </div>
                    <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg border">
                      <div className="flex-1 text-xs text-gray-600 font-mono truncate">
                        {shareUrl}
                      </div>
                      <button
                        onClick={handleCopyUrl}
                        className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 rounded transition-colors flex-shrink-0"
                        title={t('dataProduct.share.tooltips.copyUrl')}
                      >
                        {copied ? (
                          <Check className="h-4 w-4 text-green-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                      <a
                        href={shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 rounded transition-colors flex-shrink-0"
                        title={t('dataProduct.share.tooltips.openInNewTab')}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    onClick={handleRevokeExposure}
                    disabled={isRevokingExposure}
                    className="px-3 py-2 text-sm text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isRevokingExposure && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    {t('dataProduct.share.buttons.revokeAccess')}
                  </button>
                </div>
              </div>
            )}

            {!isLoadingExposures && !hasExistingExposure && (
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-900 mb-2 block">
                    {t('dataProduct.share.exposureName')}
                  </label>
                  <input
                    type="text"
                    value={exposureName}
                    onChange={(e) => setExposureName(e.target.value)}
                    placeholder={t('dataProduct.share.exposureNamePlaceholder')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Clock className="h-4 w-4 text-gray-500" />
                    <span className="text-sm font-medium text-gray-900">
                      {t('dataProduct.share.accessDuration')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {durations.map((duration) => (
                      <motion.label
                        key={duration.value}
                        className={`flex items-center justify-center p-3 rounded-lg border cursor-pointer transition-all text-sm font-medium ${
                          selectedDuration === duration.value
                            ? 'border-primary-500 bg-primary-50 text-primary-hover'
                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700'
                        }`}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        <input
                          type="radio"
                          name="duration"
                          value={duration.value}
                          checked={selectedDuration === duration.value}
                          onChange={(e) => setSelectedDuration(e.target.value)}
                          className="sr-only"
                        />
                        {duration.label}
                      </motion.label>
                    ))}
                  </div>
                  <div className="text-xs text-gray-500 mt-2">
                    {getDurationDescription(selectedDuration)}
                  </div>
                </div>

                <div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
                  <p className="text-xs text-orange-700">
                    <span className="font-medium">
                      {t('dataProduct.share.securityWarning.title')}
                    </span>{' '}
                    {t('dataProduct.share.securityWarning.message')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 p-4 border-t border-gray-100 bg-gray-50 rounded-b-xl">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 transition-colors"
            >
              {t('dataProduct.share.buttons.cancel')}
            </button>
            {!hasExistingExposure && (
              <button
                onClick={handleCreateExposure}
                disabled={isCreatingExposure || !exposureName.trim()}
                className="px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isCreatingExposure && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                {t('dataProduct.share.buttons.createExposure')}
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
