import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  Share2,
  Copy,
  X,
  Check,
  Eye,
  EyeOff,
  Plus,
  Calendar,
  Hash,
  Download,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  useCreateDownloadTokenMutation,
  useListDownloadTokensQuery,
} from '@/modules/data-product/data-product';
import type { CreateTokenRequest } from '@/modules/data-product/interface';

interface ShareDataProductModalProps {
  isVisible: boolean;
  onClose: () => void;
  isSticky: boolean;
  onStickyToggle: () => void;
  dataProductId: string;
  dataProductName?: string;
  ownerId: string;
}

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function ShareDataProductModal({
  isVisible,
  onClose,
  isSticky,
  onStickyToggle,
  dataProductId,
  dataProductName = 'Data Product',
  ownerId,
}: ShareDataProductModalProps) {
  const { t } = useTranslation();
  const [keyName, setKeyName] = useState<string>('');
  const [isCopied, setIsCopied] = useState<string>('');
  const [visibleTokens, setVisibleTokens] = useState<Set<string>>(new Set());
  const [generatingLinks, setGeneratingLinks] = useState<Set<string>>(
    new Set()
  );
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string>('');

  const [
    createDownloadToken,
    { isLoading: isCreatingToken, error: createError },
  ] = useCreateDownloadTokenMutation();
  const {
    data: tokens = [],
    isLoading: isLoadingTokens,
    error: listError,
    refetch: refetchTokens,
  } = useListDownloadTokensQuery(dataProductId, {
    skip: !isVisible || !dataProductId,
  });

  const reversedTokens = [...tokens].reverse();

  const getTimeRemaining = (expiresAt: string) => {
    const now = new Date();
    const expiry = new Date(expiresAt);
    const diff = expiry.getTime() - now.getTime();
    if (diff <= 0) return t('shareDataProduct.timeRemaining.expired');
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) {
      return t('shareDataProduct.timeRemaining.hoursMinutes', {
        hours,
        minutes,
      });
    }
    return t('shareDataProduct.timeRemaining.minutes', { minutes });
  };

  const handleCreateNewToken = async () => {
    if (!keyName.trim()) return;

    try {
      const request: CreateTokenRequest = {
        ownerId: ownerId,
        token_name: keyName.trim(),
      };

      const result = await createDownloadToken({
        ownerId: dataProductId,
        request,
      }).unwrap();

      setKeyName('');
      setNewlyCreatedToken(result.id);
      setTimeout(() => setNewlyCreatedToken(''), 3000);
      refetchTokens();
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
    }
  };

  const handleDirectDownload = (token: any) => {
    const fullDownloadUrl = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'https://backend.speedymesh.local'}${token.download_url}`;
    window.open(fullDownloadUrl, '_blank');
  };

  const handleGenerateDownloadLink = async (tokenId: string) => {
    setGeneratingLinks((prev) => new Set(prev).add(tokenId));
    try {
      const token = tokens.find((t: { id: string }) => t.id === tokenId);
      if (token) {
        const fullDownloadUrl = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'https://backend.speedymesh.local'}${token.download_url}`;
        await handleCopyToClipboard(tokenId, fullDownloadUrl);
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
    } finally {
      setGeneratingLinks((prev) => {
        const newSet = new Set(prev);
        newSet.delete(tokenId);
        return newSet;
      });
    }
  };

  const handleCopyToClipboard = async (tokenId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setIsCopied(tokenId);
      setTimeout(() => setIsCopied(''), 2000);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
      const textArea = document.createElement('textarea');
      textArea.value = value;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setIsCopied(tokenId);
      setTimeout(() => setIsCopied(''), 2000);
    }
  };

  const handleToggleTokenVisibility = (tokenId: string) => {
    setVisibleTokens((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(tokenId)) {
        newSet.delete(tokenId);
      } else {
        newSet.add(tokenId);
      }
      return newSet;
    });
  };

  const handleClose = () => {
    setIsCopied('');
    setKeyName('');
    setVisibleTokens(new Set());
    setGeneratingLinks(new Set());
    setNewlyCreatedToken('');
    onClose();
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (isVisible && !target.closest('[data-share-ui]')) {
        if (!target.closest('[data-share-button]')) {
          handleClose();
        }
      }
    };

    if (isVisible) {
      document.addEventListener('mousedown', handleClickOutside);
      return () =>
        document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isVisible]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isVisible) {
        handleClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isVisible]);

  return (
    <AnimatePresence>
      {isVisible && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/20 z-30 md:hidden"
            onClick={handleClose}
          />

          <motion.div
            data-share-ui
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{
              duration: 0.3,
              ease: [0.4, 0.0, 0.2, 1],
              type: 'spring',
              stiffness: 300,
              damping: 30,
            }}
            className={`${
              isSticky
                ? 'fixed top-4 right-4 z-50'
                : 'absolute top-4 right-4 z-40'
            } bg-white border border-gray-200 rounded-lg shadow-xl p-6 w-[520px] max-w-[90vw] backdrop-blur-sm max-h-[80vh] overflow-y-auto`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <motion.div
                  initial={{ rotate: 0 }}
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.5, ease: 'easeInOut' }}
                >
                  <Share2 className="h-5 w-5 text-primary" />
                </motion.div>
                <h3 className="text-lg font-semibold text-gray-800">
                  {t('shareDataProduct.title')}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <motion.button
                  onClick={onStickyToggle}
                  className="p-1.5 text-gray-400 hover:text-primary hover:bg-primary/10 rounded-md transition-all duration-200"
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  title={
                    isSticky
                      ? t('shareDataProduct.unpinFromView')
                      : t('shareDataProduct.pinToStayVisible')
                  }
                >
                  <motion.div
                    animate={{ rotate: isSticky ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    {isSticky ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </motion.div>
                </motion.button>
                <motion.button
                  onClick={handleClose}
                  className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-all duration-200"
                  whileHover={{ scale: 1.1, rotate: 90 }}
                  whileTap={{ scale: 0.9 }}
                  title={t('shareDataProduct.closeSharePanel')}
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            </div>

            <motion.p
              className="text-sm text-gray-600 mb-6 flex items-center gap-2"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
            >
              <span className="w-2 h-2 bg-primary rounded-full animate-pulse"></span>
              {t('shareDataProduct.generateTokensFor')} "{dataProductName}"
            </motion.p>

            <motion.div
              className="bg-gray-50 rounded-lg p-4 mb-6"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <div className="flex items-center gap-2 mb-3">
                <Plus className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-medium text-gray-800">
                  {t('shareDataProduct.createNewToken.title')}
                </h4>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t('shareDataProduct.createNewToken.tokenNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        keyName.trim() &&
                        !isCreatingToken
                      ) {
                        handleCreateNewToken();
                      }
                    }}
                    placeholder={t(
                      'shareDataProduct.createNewToken.tokenNamePlaceholder'
                    )}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                    disabled={isCreatingToken}
                    autoFocus
                  />
                </div>

                {createError && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-2 text-red-600 text-xs bg-red-50 p-2 rounded-md"
                  >
                    <AlertCircle className="h-3 w-3" />
                    <span>
                      {t('shareDataProduct.createNewToken.createError')}
                    </span>
                  </motion.div>
                )}

                <motion.button
                  onClick={handleCreateNewToken}
                  disabled={!keyName.trim() || isCreatingToken}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
                    !keyName.trim() || isCreatingToken
                      ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                      : 'bg-primary text-white hover:bg-primary/90'
                  }`}
                  whileHover={
                    !keyName.trim() || isCreatingToken ? {} : { scale: 1.02 }
                  }
                  whileTap={
                    !keyName.trim() || isCreatingToken ? {} : { scale: 0.98 }
                  }
                >
                  {isCreatingToken ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t('shareDataProduct.createNewToken.creatingButton')}
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      {t('shareDataProduct.createNewToken.generateButton')}
                    </>
                  )}
                </motion.button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <div className="flex items-center gap-2 mb-4">
                <Hash className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-medium text-gray-800">
                  {t('shareDataProduct.tokensList.title')} ({tokens.length})
                </h4>
                {isLoadingTokens && (
                  <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                )}
              </div>

              {listError && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 text-red-600 text-xs bg-red-50 p-3 rounded-md mb-4"
                >
                  <AlertCircle className="h-4 w-4" />
                  <span>{t('shareDataProduct.tokensList.loadError')}</span>
                </motion.div>
              )}
              <div className="space-y-3 max-h-64 overflow-y-auto">
                <AnimatePresence>
                  {reversedTokens.map((token: any, index: number) => {
                    const isVisible = visibleTokens.has(token.id);
                    const isGenerating = generatingLinks.has(token.id);
                    const isExpired = new Date(token.expires_at) <= new Date();
                    const isNewlyCreated = newlyCreatedToken === token.id;

                    return (
                      <motion.div
                        key={token.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        transition={{ delay: index * 0.1 }}
                        className={`relative overflow-hidden rounded-lg p-3 border transition-all duration-300 ${
                          isExpired
                            ? 'border-red-200 bg-red-50/30'
                            : isNewlyCreated
                              ? 'border-primary/30 bg-primary/5'
                              : 'border-gray-200 bg-white'
                        }`}
                      >
                        {isNewlyCreated && (
                          <motion.div
                            className="absolute inset-0 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent"
                            initial={{ x: '-100%' }}
                            animate={{ x: '100%' }}
                            transition={{
                              duration: 2,
                              repeat: 2,
                              ease: 'easeInOut',
                            }}
                          />
                        )}

                        <div className="relative z-10">
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex-1">
                              <h5
                                className={`text-sm font-medium mb-1 ${
                                  isExpired
                                    ? 'text-red-700'
                                    : isNewlyCreated
                                      ? 'text-primary font-semibold'
                                      : 'text-gray-800'
                                }`}
                              >
                                {token.token_name}
                                {isNewlyCreated && (
                                  <motion.span
                                    initial={{ opacity: 0, scale: 0 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary"
                                  >
                                    {t(
                                      'shareDataProduct.tokensList.newTokenBadge'
                                    )}
                                  </motion.span>
                                )}
                              </h5>
                              <div className="flex items-center gap-3 text-xs text-gray-500">
                                <span className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3" />
                                  {t('shareDataProduct.dateFormat.created', {
                                    date: formatDate(token.created_at),
                                  })}
                                </span>
                                <span
                                  className={`flex items-center gap-1 ${isExpired ? 'text-red-500' : ''}`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${isExpired ? 'bg-red-400' : 'bg-orange-400'}`}
                                  ></span>
                                  {isExpired
                                    ? t(
                                        'shareDataProduct.timeRemaining.expired'
                                      )
                                    : getTimeRemaining(token.expires_at)}
                                </span>
                              </div>
                            </div>
                            <motion.button
                              onClick={() =>
                                handleToggleTokenVisibility(token.id)
                              }
                              className="p-1 text-gray-400 hover:text-primary hover:bg-primary/10 rounded transition-colors"
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              title={
                                isVisible
                                  ? t(
                                      'shareDataProduct.tokensList.hideTokenDetails'
                                    )
                                  : t(
                                      'shareDataProduct.tokensList.showTokenDetails'
                                    )
                              }
                            >
                              {isVisible ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </motion.button>
                          </div>

                          <AnimatePresence>
                            {isVisible && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden"
                              >
                                <div className="space-y-3 mt-2">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                      {t(
                                        'shareDataProduct.tokensList.tokenValue'
                                      )}
                                    </label>
                                    <div className="flex items-center gap-2">
                                      <motion.code
                                        className="flex-1 text-xs font-mono bg-gray-50 border rounded px-2 py-1.5 text-gray-800 break-all select-all"
                                        whileHover={{ scale: 1.01 }}
                                        transition={{ duration: 0.1 }}
                                      >
                                        {token.token_value}
                                      </motion.code>
                                      <motion.button
                                        onClick={() =>
                                          handleCopyToClipboard(
                                            token.id,
                                            token.token_value
                                          )
                                        }
                                        className={`flex items-center justify-center w-8 h-8 rounded text-xs font-medium transition-all duration-200 ${
                                          isCopied === token.id
                                            ? 'bg-green-100 text-green-700 border border-green-200'
                                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        }`}
                                        whileHover={{ scale: 1.05 }}
                                        whileTap={{ scale: 0.95 }}
                                        disabled={isCopied === token.id}
                                        title={t(
                                          'shareDataProduct.tokensList.copyTokenValue'
                                        )}
                                      >
                                        <AnimatePresence mode="wait">
                                          {isCopied === token.id ? (
                                            <motion.div
                                              key="check"
                                              initial={{ scale: 0 }}
                                              animate={{ scale: 1 }}
                                              exit={{ scale: 0 }}
                                            >
                                              <Check className="h-3 w-3" />
                                            </motion.div>
                                          ) : (
                                            <motion.div
                                              key="copy"
                                              initial={{ scale: 0 }}
                                              animate={{ scale: 1 }}
                                              exit={{ scale: 0 }}
                                            >
                                              <Copy className="h-3 w-3" />
                                            </motion.div>
                                          )}
                                        </AnimatePresence>
                                      </motion.button>
                                    </div>
                                  </div>

                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                      {t('shareDataProduct.tokensList.actions')}
                                    </label>
                                    <div className="flex gap-2">
                                      <motion.button
                                        onClick={() =>
                                          handleDirectDownload(token)
                                        }
                                        disabled={isExpired}
                                        className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded text-xs font-medium transition-all duration-200 ${
                                          isExpired
                                            ? 'bg-red-100 text-red-400 cursor-not-allowed'
                                            : 'bg-primary text-white hover:bg-primary/90'
                                        }`}
                                        whileHover={
                                          isExpired ? {} : { scale: 1.02 }
                                        }
                                        whileTap={
                                          isExpired ? {} : { scale: 0.98 }
                                        }
                                        title={
                                          isExpired
                                            ? t(
                                                'shareDataProduct.tokensList.tokenExpired'
                                              )
                                            : t(
                                                'shareDataProduct.tokensList.downloadDirectly'
                                              )
                                        }
                                      >
                                        {isExpired ? (
                                          <>
                                            <AlertCircle className="h-3 w-3" />
                                            {t(
                                              'shareDataProduct.tokensList.expiredButton'
                                            )}
                                          </>
                                        ) : (
                                          <>
                                            <ExternalLink className="h-3 w-3" />
                                            {t(
                                              'shareDataProduct.tokensList.downloadButton'
                                            )}
                                          </>
                                        )}
                                      </motion.button>
                                      <motion.button
                                        onClick={() =>
                                          handleGenerateDownloadLink(token.id)
                                        }
                                        disabled={isExpired || isGenerating}
                                        className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded text-xs font-medium transition-all duration-200 ${
                                          isExpired
                                            ? 'bg-red-100 text-red-400 cursor-not-allowed'
                                            : isGenerating
                                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        }`}
                                        whileHover={
                                          isExpired || isGenerating
                                            ? {}
                                            : { scale: 1.02 }
                                        }
                                        whileTap={
                                          isExpired || isGenerating
                                            ? {}
                                            : { scale: 0.98 }
                                        }
                                        title={
                                          isExpired
                                            ? t(
                                                'shareDataProduct.tokensList.tokenExpired'
                                              )
                                            : t(
                                                'shareDataProduct.tokensList.copyDownloadLink'
                                              )
                                        }
                                      >
                                        {isGenerating ? (
                                          <>
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                            {t(
                                              'shareDataProduct.tokensList.copyingButton'
                                            )}
                                          </>
                                        ) : isExpired ? (
                                          <>
                                            <AlertCircle className="h-3 w-3" />
                                            {t(
                                              'shareDataProduct.tokensList.expiredButton'
                                            )}
                                          </>
                                        ) : (
                                          <>
                                            <Download className="h-3 w-3" />
                                            {t(
                                              'shareDataProduct.tokensList.copyLinkButton'
                                            )}
                                          </>
                                        )}
                                      </motion.button>
                                    </div>
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
              {!isLoadingTokens && tokens.length === 0 && (
                <motion.div
                  className="text-center py-8 text-gray-500"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 }}
                >
                  <Hash className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                  <p className="text-sm">
                    {t('shareDataProduct.tokensList.noTokensTitle')}
                  </p>
                  <p className="text-xs">
                    {t('shareDataProduct.tokensList.noTokensSubtitle')}
                  </p>
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
