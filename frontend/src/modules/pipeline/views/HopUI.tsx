import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  RefreshCw,
  Maximize2,
  Minimize2,
  CheckCircle2,
  AlertCircle,
  FileCode2,
  Hourglass,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  useGetHopAvailabilityQuery,
  useLazyRetryHopWorkspaceQuery,
} from '../hop';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { toast } from 'react-toastify';

interface HopUIProps {
  name: string;
  embedded?: boolean;
}

const formatElapsed = (totalSeconds: number) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const HopUI = ({ name, embedded = false }: HopUIProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const {
    data,
    isLoading: pipelineLoading,
    refetch: pipelineQueryRefetch,
  } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });
  // poll while the workspace is coming up so the page flips to the Hop UI
  // by itself — the iframe is only mounted once the state is "running"
  const [pollingInterval, setPollingInterval] = useState(0);
  const {
    data: hopData,
    error,
    isLoading: hopLoading,
    refetch: hopRefetch,
  } = useGetHopAvailabilityQuery(undefined, { pollingInterval });
  const [triggerWorkspaceRetry] = useLazyRetryHopWorkspaceQuery();

  const [updatePipeline] = useUpdatePipelineMutation();
  const [isValidating, setIsValidating] = useState(false);

  const iframeUrl = hopData?.hop_web_ui_url || '';

  // workspace lifecycle: none | starting | queued | running | error
  // (fallback for a backend without the workspace field: url ⇒ running).
  // a transient poll error (dev-server reload, brief 502) folds into
  // "starting" so the page keeps polling and recovers, instead of stranding
  // the user on a terminal error screen.
  const workspace = hopData?.workspace;
  const wsState: string =
    workspace?.state ?? (iframeUrl ? 'running' : error ? 'starting' : 'none');
  const queuePosition: number | null = workspace?.queue_position ?? null;

  useEffect(() => {
    const busy = wsState === 'starting' || wsState === 'queued';
    setPollingInterval(busy ? 4000 : 0);
  }, [wsState]);

  // elapsed seconds since the workspace started booting
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (wsState !== 'starting') {
      setElapsed(0);
      return;
    }
    const startedAt = workspace?.since ? workspace.since * 1000 : Date.now();
    const tick = () =>
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [wsState, workspace?.since]);

  const handleWorkspaceRetry = async () => {
    try {
      await triggerWorkspaceRetry();
    } finally {
      hopRefetch();
    }
  };

  useEffect(() => {
    setIframeLoading(Boolean(iframeUrl));
  }, [iframeUrl]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  useEffect(() => {
    if (isFullscreen) {
      document.body.classList.add('overflow-hidden');
    } else {
      document.body.classList.remove('overflow-hidden');
    }
    return () => {
      document.body.classList.remove('overflow-hidden');
    };
  }, [isFullscreen]);

  const navigateToPipelines = () => {
    router.push('/pipelines');
  };

  const handleRefresh = () => {
    setIframeLoading(true);
    try {
      pipelineQueryRefetch?.();
      // also re-poll the workspace state, so Refresh recovers from a
      // transient /hop/ failure without a full page reload
      hopRefetch?.();
    } catch {}

    setTimeout(() => {
      if (!iframeRef.current || !iframeUrl) {
        setIframeLoading(false);
        return;
      }

      const [withoutHash, ...hashParts] = iframeUrl.split('#');
      const hash = hashParts.length ? `#${hashParts.join('#')}` : '';

      const separator = withoutHash.includes('?') ? '&' : '?';
      const newSrc = `${withoutHash}${separator}__refresh_ts=${Date.now()}${hash}`;

      try {
        iframeRef.current.src = newSrc;
      } catch {
        setIframeLoading(false);
      }
    }, 3000);
  };

  const handleValidate = async () => {
    if (!data) {
      toast.error(t('pipeline.toast.noPipelineData'), {
        position: 'top-right',
      });
      return;
    }

    setIsValidating(true);
    try {
      const response = await updatePipeline({
        name: data.name ?? 'Pipeline Name',
        created: data.created ?? new Date().toISOString(),
        description: data.description ?? '',
      });

      if ('data' in response && response.data.status === 'success') {
        toast.success(t('pipeline.toast.pipelineValidated'), {
          position: 'top-right',
        });
      } else {
        toast.error(t('pipeline.toast.pipelineValidateFailed'), {
          position: 'top-right',
        });
      }
    } catch {
      toast.error(t('pipeline.toast.pipelineValidateError'), {
        position: 'top-right',
      });
    } finally {
      setIsValidating(false);
    }
  };

  /* ── Shared page header (plain function to avoid inner-component remount) ── */
  const renderPageHeader = () => (
    <div className="flex items-start justify-between">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 bg-[#e0f2f1] rounded-[12px] flex items-center justify-center shrink-0">
          <FileCode2 className="w-6 h-6 text-[#56a09a]" />
        </div>
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {name}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {data?.description || t('hop.pageSubtitle')}
          </p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2 mt-3">
        <button
          onClick={handleValidate}
          disabled={pipelineLoading || isValidating || !data}
          className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#56a09a] hover:bg-[#4a908a] text-[14px] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4" />
          {isValidating ? t('common.validating') : t('common.validate')}
        </button>

        <button
          onClick={handleRefresh}
          className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#374151] hover:bg-gray-50 transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          {t('pipeline.refresh')}
        </button>

        <button
          onClick={() => setIsFullscreen(true)}
          disabled={!iframeUrl}
          className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#374151] hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Maximize2 className="w-4 h-4" />
          {t('hop.openFullScreen')}
        </button>
      </div>
    </div>
  );

  if (hopLoading || pipelineLoading) {
    return (
      <div
        className={
          embedded
            ? 'flex items-center justify-center h-48'
            : 'h-full flex flex-col overflow-visible px-8 py-6 gap-6'
        }
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
          <p className="text-[14px] text-[#6b7280]">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
        {/* Breadcrumb */}
        <button
          onClick={navigateToPipelines}
          className="flex items-center gap-1.5 text-[13px] text-[#56a09a] hover:text-[#4a908a] transition-colors w-fit"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('pipeline.backToPipelines')}
        </button>

        {renderPageHeader()}

        {/* Error card */}
        <div className="flex items-start gap-3 p-4 bg-[#fef2f2] border border-[#fecaca] rounded-[12px]">
          <AlertCircle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-[14px] font-medium text-[#991b1b] mb-1">
              {t('hop.connectionError')}
            </p>
            <p className="text-[13px] text-[#b91c1c]">
              {t('addProcess.errorMessage')}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={handleRefresh}
            disabled={iframeLoading}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#56a09a] hover:bg-[#4a908a] text-[14px] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className="w-4 h-4" />
            {t('pipeline.refresh')}
          </button>
          <button
            onClick={navigateToPipelines}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#374151] hover:bg-gray-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('pipeline.backToPipelines')}
          </button>
        </div>
      </div>
    );
  }

  if (embedded) {
    return (
      <div className="w-full">
        {iframeUrl ? (
          <div className="relative">
            {iframeLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
                <div className="w-8 h-8 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            <iframe
              ref={iframeRef}
              src={iframeUrl}
              className="w-full border-none"
              style={{ height: '640px' }}
              onLoad={() => setIframeLoading(false)}
              title={name}
            />
          </div>
        ) : (
          <div className="h-48 flex flex-col items-center justify-center bg-[#f9fafb] border-2 border-dashed border-[#d1d5db] rounded-[8px] gap-3">
            <AlertCircle className="w-8 h-8 text-[#ef4444]" />
            <p className="text-[13px] text-[#374151]">
              {t('hop.noContentAvailable')}
            </p>
            <button
              onClick={handleRefresh}
              className="flex items-center gap-2 h-8 px-4 rounded-[8px] bg-[#56a09a] text-[13px] text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('pipeline.refresh')}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9999] bg-white w-screen h-screen overflow-hidden flex flex-col'
          : 'h-full flex flex-col overflow-visible px-8 py-6 gap-6'
      }
    >
      {!isFullscreen && (
        <>
          {/* Breadcrumb */}
          <button
            onClick={navigateToPipelines}
            className="flex items-center gap-1.5 text-[13px] text-[#56a09a] hover:text-[#4a908a] transition-colors w-fit"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('pipeline.backToPipelines')}
          </button>

          {/* Title + action buttons */}
          {renderPageHeader()}
        </>
      )}

      {/* iframe area — the Hop UI is only mounted once the workspace is
          actually running, so a booting instance can never leak a raw
          502/404 page into the app */}
      <div className={isFullscreen ? 'flex-1 relative' : 'relative'}>
        {wsState === 'running' && iframeUrl ? (
          <>
            {iframeLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-[14px] z-10">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
                  <p className="text-[13px] text-[#6b7280]">
                    {t('common.loading')}
                  </p>
                </div>
              </div>
            )}
            <iframe
              ref={iframeRef}
              src={iframeUrl}
              className={
                isFullscreen
                  ? 'w-full h-full border-none'
                  : 'w-full rounded-[14px] border border-[#e5e7eb]'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
              onLoad={() => setIframeLoading(false)}
              title={name}
            />
          </>
        ) : wsState === 'starting' ? (
          /* workspace is booting — honest progress instead of a dead spinner */
          <div
            className={
              isFullscreen
                ? 'flex flex-col items-center justify-center w-full h-full bg-[#f9fafb] gap-4'
                : 'flex flex-col items-center justify-center w-full bg-[#f9fafb] border-2 border-dashed border-[#d1d5db] rounded-[14px] gap-4'
            }
            style={isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }}
          >
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 border-4 border-[#e0f2f1] rounded-full" />
              <div className="absolute inset-0 border-4 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
            </div>
            <p className="text-[16px] font-medium text-[#111827]">
              {t('hop.starting.title')}
            </p>
            <div className="flex flex-col gap-2">
              {[
                t('hop.starting.stepPrepare'),
                t('hop.starting.stepEngine'),
                t('hop.starting.stepFinish'),
              ].map((label, idx) => {
                const activeStep = elapsed < 20 ? 0 : elapsed < 75 ? 1 : 2;
                const done = idx < activeStep;
                const active = idx === activeStep;
                return (
                  <div key={label} className="flex items-center gap-2">
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#56a09a]" />
                    ) : (
                      <div
                        className={`w-4 h-4 rounded-full border-2 ${
                          active
                            ? 'border-[#56a09a] animate-pulse'
                            : 'border-[#d1d5db]'
                        }`}
                      />
                    )}
                    <span
                      className={`text-[13px] ${
                        active
                          ? 'text-[#111827] font-medium'
                          : done
                            ? 'text-[#56a09a]'
                            : 'text-[#9ca3af]'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[13px] text-[#6b7280]">
              {t('hop.starting.elapsedLabel')}: {formatElapsed(elapsed)}
            </p>
            <p className="text-[13px] text-[#9ca3af] max-w-md text-center px-6">
              {t('hop.starting.note')}
            </p>
          </div>
        ) : wsState === 'queued' ? (
          /* all workspace slots are busy — show the position, update live */
          <div
            className={
              isFullscreen
                ? 'flex flex-col items-center justify-center w-full h-full bg-[#f9fafb] gap-4'
                : 'flex flex-col items-center justify-center w-full bg-[#f9fafb] border-2 border-dashed border-[#d1d5db] rounded-[14px] gap-4'
            }
            style={isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }}
          >
            <div className="w-12 h-12 bg-[#e0f2f1] rounded-full flex items-center justify-center">
              <Hourglass className="w-6 h-6 text-[#56a09a]" />
            </div>
            <p className="text-[16px] font-medium text-[#111827]">
              {t('hop.waitingInQueueMessageTitle')}
            </p>
            <p className="text-[13px] text-[#6b7280] max-w-md text-center px-6">
              {t('hop.waitingInQueueMessageDescription')}
            </p>
            {queuePosition ? (
              <p className="text-[14px] font-medium text-[#56a09a]">
                {t('hop.queuePosition', { position: queuePosition })}
              </p>
            ) : null}
          </div>
        ) : wsState === 'error' ? (
          /* provisioning failed — say so and offer a retry */
          <div
            className={
              isFullscreen
                ? 'flex flex-col items-center justify-center w-full h-full bg-[#f9fafb] gap-4'
                : 'flex flex-col items-center justify-center w-full bg-[#f9fafb] border-2 border-dashed border-[#d1d5db] rounded-[14px] gap-4'
            }
            style={isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }}
          >
            <div className="w-12 h-12 bg-[#fee2e2] rounded-full flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-[#ef4444]" />
            </div>
            <p className="text-[14px] font-medium text-[#374151]">
              {t('hop.startFailed')}
            </p>
            {workspace?.message ? (
              <p className="text-[13px] text-[#6b7280] max-w-md text-center px-6">
                {workspace.message}
              </p>
            ) : null}
            <button
              onClick={handleWorkspaceRetry}
              className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#56a09a] hover:bg-[#4a908a] text-[14px] text-white transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              {t('hop.retry')}
            </button>
          </div>
        ) : (
          <div
            className={
              isFullscreen
                ? 'flex flex-col items-center justify-center w-full h-full bg-[#f9fafb]'
                : 'flex flex-col items-center justify-center w-full bg-[#f9fafb] border-2 border-dashed border-[#d1d5db] rounded-[14px] gap-4'
            }
            style={isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }}
          >
            <div className="w-12 h-12 bg-[#fee2e2] rounded-full flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-[#ef4444]" />
            </div>
            <p className="text-[14px] font-medium text-[#374151]">
              {t('hop.noContentAvailable')}
            </p>
            {!isFullscreen && (
              <div className="flex gap-3">
                <button
                  onClick={handleRefresh}
                  className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#56a09a] hover:bg-[#4a908a] text-[14px] text-white transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  {t('pipeline.refresh')}
                </button>
                <button
                  onClick={navigateToPipelines}
                  className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#374151] hover:bg-gray-50 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('pipeline.backToPipelines')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen floating toolbar */}
      {isFullscreen && (
        <div className="absolute bottom-6 left-6 flex flex-wrap items-center gap-2 z-[10000]">
          <button
            onClick={handleValidate}
            disabled={pipelineLoading || isValidating || !data}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#56a09a] hover:bg-[#4a908a] text-[14px] text-white shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-4 h-4" />
            {isValidating ? t('common.validating') : t('common.validate')}
          </button>

          <button
            onClick={handleRefresh}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-white/90 hover:bg-white border border-[#e5e7eb] text-[14px] text-[#374151] shadow-md backdrop-blur-sm transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            {t('pipeline.refresh')}
          </button>

          <button
            onClick={navigateToPipelines}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-white/90 hover:bg-white border border-[#e5e7eb] text-[14px] text-[#374151] shadow-md backdrop-blur-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('pipeline.backToPipelines')}
          </button>

          <button
            onClick={() => setIsFullscreen(false)}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-[#1f2937]/90 hover:bg-[#1f2937] text-[14px] text-white shadow-md backdrop-blur-sm transition-colors"
          >
            <Minimize2 className="w-4 h-4" />
            {t('hop.closeFullScreen')}
          </button>
        </div>
      )}
    </div>
  );
};
