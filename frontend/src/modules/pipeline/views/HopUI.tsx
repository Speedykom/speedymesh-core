import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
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
  useIssueHopProxySessionMutation,
  useLazyRetryHopWorkspaceQuery,
  useMigrateHopWorkspaceMutation,
} from '../hop';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { BackButton } from '@/common/components/ui/BackButton';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { Status } from '@/common/components/ui/Status';
import { ErrorState } from '@/common/components/ui/ErrorState';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import PipelineChecksPanel from '../components/PipelineChecksPanel';
import PipelineTestResult from '../components/PipelineTestResult';
import { useSavedPipelineTestRun } from '../hooks/useSavedPipelineTestRun';

interface HopUIProps {
  name: string;
  embedded?: boolean;
  /** Iframe height in embedded mode — a number of pixels, or any CSS height value. Defaults to 640px. */
  embeddedHeight?: number | string;
}

const CENTERED_STATE =
  'flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]';

const formatElapsed = (totalSeconds: number) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

type MigrationHandoffState =
  | 'editing'
  | 'handoff_requested'
  | 'submitting'
  | 'waiting_for_workspace'
  | 'outcome_unknown';

type MigrationError = {
  data?: {
    workspace_restored?: boolean;
  };
};

export const HopUI = ({
  name,
  embedded = false,
  embeddedHeight = 640,
}: HopUIProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const testRun = useSavedPipelineTestRun(name);
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const [migrationHandoff, setMigrationHandoff] =
    useState<MigrationHandoffState>('editing');
  const migrationDispatchStarted = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewportSyncTimers = useRef<number[]>([]);

  const clearViewportSyncTimers = () => {
    viewportSyncTimers.current.forEach((timer) => window.clearTimeout(timer));
    viewportSyncTimers.current = [];
  };

  // RAP creates its SVG canvas asynchronously after the iframe load event.
  // In an embedded iframe it can therefore receive its first size while the
  // parent layout is still settling. A real resize is what makes the editor
  // recover in full-screen mode, so replay that normal code path a bounded
  // number of times after the initial load. This does not call canvasRender
  // directly and cannot create a polling loop.
  const synchronizeIframeViewport = () => {
    clearViewportSyncTimers();
    const iframe = iframeRef.current;
    if (!iframe) return;

    const dispatchResize = () => {
      if (iframe !== iframeRef.current) return;
      const { width, height } = iframe.getBoundingClientRect();
      if (width === 0 || height === 0) return;

      try {
        const iframeWindow = iframe.contentWindow;
        if (iframeWindow) {
          iframeWindow.dispatchEvent(new Event('resize'));
        }
      } catch {
        // The Hop route is same-origin in production. If a deployment embeds
        // it cross-origin, the normal browser resize handling remains intact.
      }
    };

    // The first dispatch follows the committed layout; the second covers
    // RAP's deferred canvas initialization without repeatedly repainting.
    requestAnimationFrame(() => {
      requestAnimationFrame(dispatchResize);
    });
    viewportSyncTimers.current.push(window.setTimeout(dispatchResize, 350));
  };

  const {
    data,
    error: pipelineError,
    isLoading: pipelineLoading,
    refetch: pipelineQueryRefetch,
  } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });

  const pipelineNotFound =
    (pipelineError as { status?: number } | undefined)?.status === 404;
  const pipelineMigrationRequired =
    (pipelineError as { status?: number } | undefined)?.status === 409;
  // poll while the workspace is coming up so the page flips to the Hop UI
  // by itself — the iframe is only mounted once the state is "running"
  const [pollingInterval, setPollingInterval] = useState(0);
  const {
    data: hopData,
    error,
    isLoading: hopLoading,
    isFetching: hopFetching,
    refetch: hopRefetch,
  } = useGetHopAvailabilityQuery(undefined, {
    pollingInterval,
    refetchOnMountOrArgChange: true,
  });
  const [workspaceStatusFresh, setWorkspaceStatusFresh] = useState(false);
  const [triggerWorkspaceRetry, { isFetching: isRetryingWorkspace }] =
    useLazyRetryHopWorkspaceQuery();
  const [migrateWorkspace, { isLoading: isMigrating }] =
    useMigrateHopWorkspaceMutation();
  const [issueHopProxySession] = useIssueHopProxySessionMutation();
  const [securedIframeUrl, setSecuredIframeUrl] = useState('');
  // The iframe may only mount once the short-lived HttpOnly cookie exists.
  // Remember which workspace URL failed the exchange so a later status for a
  // different workspace retries automatically, while a real failure can show
  // the terminal unavailable screen instead of an endless loader.
  const [failedProxySessionUrl, setFailedProxySessionUrl] = useState('');
  // Manual refresh after a failed exchange must replay it; the status query
  // alone returns the same URL and would not re-run the effect.
  const [proxySessionAttempt, setProxySessionAttempt] = useState(0);

  const [updatePipeline] = useUpdatePipelineMutation();
  const [isValidating, setIsValidating] = useState(false);
  const [validatedPipeline, setValidatedPipeline] = useState<string | null>(
    null
  );
  const [pageAlert, setPageAlert] = useState<string | null>(null);

  // RTK Query retains the old workspace response across a route remount. Do
  // not render that cached editor URL until this mount has received a fresh
  // status response; a migration may have claimed its safety lock in between.
  useEffect(() => {
    if (!hopFetching) setWorkspaceStatusFresh(true);
  }, [hopFetching]);

  const workspace = workspaceStatusFresh ? hopData?.workspace : undefined;
  const iframeUrl = workspaceStatusFresh ? hopData?.hop_web_ui_url || '' : '';
  const editorAvailable = workspace?.editor_available ?? Boolean(iframeUrl);
  const proxySessionReady =
    securedIframeUrl === iframeUrl && Boolean(iframeUrl);
  const proxySessionFailed =
    Boolean(iframeUrl) && failedProxySessionUrl === iframeUrl;
  const migrationEditorAvailable =
    !embedded &&
    pipelineMigrationRequired &&
    hopData?.workspace?.state === 'migration_required' &&
    editorAvailable &&
    proxySessionReady;

  // Browser iframes cannot attach the SPA bearer token. Exchange it for a
  // short-lived, HttpOnly cookie on the frontend origin before rendering Hop.
  // A stale URL is never reused after lifecycle status changes.
  useEffect(() => {
    let cancelled = false;
    if (!iframeUrl || !editorAvailable) {
      setSecuredIframeUrl('');
      return () => {
        cancelled = true;
      };
    }

    setSecuredIframeUrl('');
    setFailedProxySessionUrl('');
    const issueSession = () =>
      issueHopProxySession()
        .unwrap()
        .then(() => {
          if (!cancelled) setSecuredIframeUrl(iframeUrl);
        })
        .catch(() => {
          if (!cancelled) {
            setSecuredIframeUrl('');
            // Only this URL may render the unavailable screen. A subsequent
            // status response for a fresh workspace retries by itself.
            setFailedProxySessionUrl(iframeUrl);
          }
        });
    void issueSession();
    // Keep an editing session alive without ever exposing its credential to
    // JavaScript. The backend session lasts five minutes.
    const refreshId = window.setInterval(() => void issueSession(), 240000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshId);
    };
  }, [editorAvailable, iframeUrl, issueHopProxySession, proxySessionAttempt]);

  // workspace lifecycle: none | starting | queued | running | error
  // (fallback for a backend without the workspace field: url ⇒ running).
  // a transient poll error (dev-server reload, brief 502) folds into
  // "starting" so the page keeps polling and recovers, instead of stranding
  // the user on a terminal error screen.
  const wsState: string =
    workspace?.state ?? (iframeUrl ? 'running' : error ? 'starting' : 'none');
  const queuePosition: number | null = workspace?.queue_position ?? null;
  // A running workspace without its cookie yet is still loading the editor,
  // not unavailable. Only a failed exchange may reach the terminal screen.
  const awaitingProxySession =
    Boolean(iframeUrl) &&
    editorAvailable &&
    !securedIframeUrl &&
    !proxySessionFailed &&
    (wsState === 'running' || wsState === 'migration_required');
  const migrationIsActive =
    pipelineMigrationRequired &&
    wsState === 'migration_required' &&
    !editorAvailable;
  const migrationOutcomeUnknown =
    pipelineMigrationRequired && wsState === 'error' && !editorAvailable;

  useEffect(() => {
    // An unknown request outcome may mean the allocator is busy while the
    // migration continues. Keep asking the authoritative endpoint instead of
    // requiring a reload before the editor can safely recover.
    const busy =
      wsState === 'starting' ||
      wsState === 'queued' ||
      migrationIsActive ||
      migrationOutcomeUnknown ||
      migrationHandoff === 'outcome_unknown';
    setPollingInterval(busy ? 4000 : 0);
  }, [migrationHandoff, migrationIsActive, migrationOutcomeUnknown, wsState]);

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
    setPageAlert(null);
    try {
      await triggerWorkspaceRetry().unwrap();
    } catch {
      setPageAlert(t('hop.migration.outcomeUnknown'));
    } finally {
      hopRefetch();
      pipelineQueryRefetch?.();
    }
  };

  const handleWorkspaceMigration = () => {
    if (!window.confirm(t('hop.migration.confirmation'))) return;
    // The layout effect below owns dispatch. This state transition commits the
    // iframe removal before the migration request can reach the backend.
    setMigrationHandoff('handoff_requested');
  };

  useEffect(() => {
    setIframeLoading(Boolean(securedIframeUrl));
  }, [securedIframeUrl]);

  useLayoutEffect(() => {
    if (
      migrationHandoff !== 'handoff_requested' ||
      migrationDispatchStarted.current
    ) {
      return;
    }

    // A layout effect runs only after React has committed the handoff state to
    // the DOM. The ref makes this single-shot even under development Strict
    // Mode's effect checks.
    migrationDispatchStarted.current = true;
    setMigrationHandoff('submitting');

    const submitMigration = async () => {
      setPageAlert(null);
      try {
        await migrateWorkspace({ confirm_saved: true }).unwrap();
        setMigrationHandoff('waiting_for_workspace');
        setPollingInterval(4000);
      } catch (error) {
        const rollbackConfirmed =
          (error as MigrationError)?.data?.workspace_restored === true;
        // A network error or timeout cannot prove the backend did not already
        // checkpoint or replace the workspace. Restore editing only when the
        // server explicitly confirms that rollback completed.
        setMigrationHandoff(rollbackConfirmed ? 'editing' : 'outcome_unknown');
        setPageAlert(
          rollbackConfirmed
            ? t('hop.migration.failed')
            : t('hop.migration.outcomeUnknown')
        );
      } finally {
        migrationDispatchStarted.current = false;
        hopRefetch();
        pipelineQueryRefetch?.();
      }
    };

    void submitMigration();
  }, [hopRefetch, migrateWorkspace, migrationHandoff, pipelineQueryRefetch, t]);

  useEffect(() => {
    if (migrationHandoff === 'outcome_unknown') {
      // Resume only from an authoritative safe state: a current workspace or
      // a legacy workspace whose editor URL was deliberately made available.
      if (
        wsState === 'running' ||
        (wsState === 'migration_required' && editorAvailable)
      ) {
        setMigrationHandoff('editing');
      }
      return;
    }

    if (wsState !== 'migration_required') {
      setMigrationHandoff('editing');
    }
  }, [editorAvailable, migrationHandoff, wsState]);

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

  useEffect(() => {
    return () => clearViewportSyncTimers();
  }, []);

  const navigateToPipelines = () => {
    router.push('/pipelines');
  };

  const handleRefresh = () => {
    setIframeLoading(true);
    // The unavailable screen appears after a failed cookie exchange; refresh
    // must replay that exchange, not only refetch the workspace status.
    setFailedProxySessionUrl('');
    if (!securedIframeUrl) setProxySessionAttempt((attempt) => attempt + 1);
    try {
      pipelineQueryRefetch?.();
      // also re-poll the workspace state, so Refresh recovers from a
      // transient /hop/ failure without a full page reload
      hopRefetch?.();
    } catch {}

    setTimeout(() => {
      if (!iframeRef.current || !securedIframeUrl) {
        setIframeLoading(false);
        return;
      }

      const [withoutHash, ...hashParts] = securedIframeUrl.split('#');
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
    setPageAlert(null);
    if (!data) {
      setPageAlert(t('pipeline.toast.noPipelineData'));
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
        // Outside full screen the check panel shows the new result.
        if (isFullscreen) setValidatedPipeline(data.name ?? '');
      } else {
        setPageAlert(t('pipeline.toast.pipelineValidateFailed'));
      }
    } catch {
      setPageAlert(t('pipeline.toast.pipelineValidateError'));
    } finally {
      setIsValidating(false);
    }
  };

  // The API has always returned check_status/check_text (set by the same
  // validation the "Validate" button triggers); the page just never showed
  // it. check_status ("pending" until the first validation runs, then
  // "success" or "failed") is also already a recognized Status vocabulary
  // key, so it drives the badge's icon/color directly; label overrides only
  // the display text.
  const validationLabel =
    data?.check_status === 'success'
      ? t('dataPipelines.validB')
      : data?.check_status === 'failed'
        ? t('dataPipelines.invalidB')
        : t('dataPipelines.pendingB');

  /* ── Shared page header (plain function to avoid inner-component remount) ── */
  const renderPageHeader = () => (
    <div className="flex items-start justify-between">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 bg-primary-100 rounded-[12px] flex items-center justify-center shrink-0">
          <FileCode2 className="w-6 h-6 text-primary" />
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[32px] font-normal leading-[48px] text-gray-900">
              {name}
            </h1>
            {data && (
              <Status
                status={data.check_status || 'pending'}
                label={validationLabel}
              />
            )}
          </div>
          <p className="text-[16px] text-gray-500 leading-6">
            {data?.description || t('hop.pageSubtitle')}
          </p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2 mt-3">
        <Button
          variant="primary"
          size="lg"
          icon={CheckCircle2}
          onClick={handleValidate}
          disabled={pipelineLoading || isValidating || !data}
        >
          {isValidating
            ? t('common.validating')
            : t('pipeline.helper.checkAgain')}
        </Button>

        <Button
          variant="neutral"
          size="lg"
          icon={RefreshCw}
          onClick={handleRefresh}
        >
          {t('buttons.refresh')}
        </Button>

        <Button
          variant="neutral"
          size="lg"
          icon={Maximize2}
          onClick={() => setIsFullscreen(true)}
          disabled={!securedIframeUrl}
          className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-gray-200 bg-white text-[14px] text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {t('hop.openFullScreen')}
        </Button>
      </div>
    </div>
  );

  if (hopLoading || pipelineLoading) {
    return (
      <div
        className={
          embedded ? 'flex items-center justify-center h-48' : CENTERED_STATE
        }
      >
        <div className="flex flex-col items-center gap-3">
          <PageLoader />
          <p className="text-[14px] text-gray-500">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (pipelineNotFound) {
    if (embedded) {
      return (
        <div className="h-48 flex flex-col items-center justify-center bg-gray-50 border-2 border-dashed border-gray-300 rounded-[8px] gap-3">
          <AlertCircle className="w-8 h-8 text-red-500" />
          <p className="text-[13px] text-gray-700">
            {t('pipeline.notFound.title')}
          </p>
        </div>
      );
    }

    return (
      <EmptyState
        icon={FileCode2}
        title={t('pipeline.notFound.title')}
        description={t('pipeline.notFound.description')}
      >
        <BackButton
          label={t('pipeline.backToPipelines')}
          onClick={navigateToPipelines}
        />
      </EmptyState>
    );
  }

  if (
    pipelineMigrationRequired &&
    !migrationEditorAvailable &&
    !migrationIsActive &&
    !migrationOutcomeUnknown &&
    !awaitingProxySession
  ) {
    if (embedded) {
      return (
        <div className="h-48 flex flex-col items-center justify-center bg-amber-50 border-2 border-dashed border-amber-300 rounded-[8px] gap-3 px-4 text-center">
          <AlertCircle className="w-8 h-8 text-amber-700" />
          <p className="text-[13px] text-amber-900">
            {t('hop.migration.notice')}
          </p>
          <button
            onClick={handleWorkspaceMigration}
            disabled={isMigrating}
            className="flex items-center gap-2 h-8 px-4 rounded-[8px] bg-amber-700 text-[13px] text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isMigrating
              ? t('hop.migration.upgrading')
              : t('hop.migration.action')}
          </button>
        </div>
      );
    }

    return (
      <div className={CENTERED_STATE}>
        <div className="flex flex-col items-center gap-4 max-w-md text-center">
          <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center">
            <AlertCircle className="w-6 h-6 text-amber-700" />
          </div>
          <p className="text-[16px] font-medium text-gray-900">
            {t('hop.migration.notice')}
          </p>
          <button
            onClick={handleWorkspaceMigration}
            disabled={isMigrating}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-amber-700 hover:bg-amber-800 text-[14px] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className="w-4 h-4" />
            {isMigrating
              ? t('hop.migration.upgrading')
              : t('hop.migration.action')}
          </button>
          <BackButton
            label={t('pipeline.backToPipelines')}
            onClick={navigateToPipelines}
          />
        </div>
      </div>
    );
  }

  if (pipelineError && !pipelineMigrationRequired) {
    if (embedded) {
      return (
        <div className="h-48 flex flex-col items-center justify-center bg-gray-50 border-2 border-dashed border-gray-300 rounded-[8px] gap-3">
          <AlertCircle className="w-8 h-8 text-red-500" />
          <p className="text-[13px] text-gray-700">
            {t('pipeline.loadError.title')}
          </p>
          <Button
            variant="primary"
            size="sm"
            icon={RefreshCw}
            onClick={() => pipelineQueryRefetch?.()}
          >
            {t('buttons.retry')}
          </Button>
        </div>
      );
    }

    return (
      <div className={CENTERED_STATE}>
        <ErrorState
          title={t('pipeline.loadError.title')}
          description={t('pipeline.loadError.description')}
          onRetry={() => pipelineQueryRefetch?.()}
          retryLabel={t('buttons.retry')}
          onHome={navigateToPipelines}
          homeLabel={t('pipeline.backToPipelines')}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
        {pageAlert && (
          <InlineAlert
            variant="error"
            message={pageAlert}
            onDismiss={() => setPageAlert(null)}
          />
        )}

        {/* Breadcrumb */}
        <BackButton
          label={t('pipeline.backToPipelines')}
          onClick={navigateToPipelines}
        />

        {renderPageHeader()}

        {/* Error card */}
        <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-[12px]">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-[14px] font-medium text-red-800 mb-1">
              {t('hop.connectionError')}
            </p>
            <p className="text-[13px] text-red-700">
              {t('addProcess.errorMessage')}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <Button
            variant="primary"
            size="lg"
            icon={RefreshCw}
            onClick={handleRefresh}
            disabled={iframeLoading}
          >
            {t('buttons.refresh')}
          </Button>
        </div>
      </div>
    );
  }

  if (embedded) {
    return (
      <div className="w-full">
        {securedIframeUrl ? (
          <div className="relative">
            {iframeLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
                <PageLoader />
              </div>
            )}
            <iframe
              ref={iframeRef}
              src={securedIframeUrl}
              className="w-full border-none"
              style={{
                height:
                  typeof embeddedHeight === 'number'
                    ? `${embeddedHeight}px`
                    : embeddedHeight,
              }}
              onLoad={() => {
                setIframeLoading(false);
                synchronizeIframeViewport();
              }}
              title={name}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
            />
          </div>
        ) : awaitingProxySession ? (
          <div
            className="flex flex-col items-center justify-center bg-gray-50 border-2 border-dashed border-gray-300 rounded-[8px] gap-3"
            style={{
              height:
                typeof embeddedHeight === 'number'
                  ? `${embeddedHeight}px`
                  : embeddedHeight,
            }}
          >
            <PageLoader />
            <p className="text-[13px] text-gray-500">{t('common.loading')}</p>
          </div>
        ) : (
          <div className="h-48 flex flex-col items-center justify-center bg-gray-50 border-2 border-dashed border-gray-300 rounded-[8px] gap-3">
            <AlertCircle className="w-8 h-8 text-red-500" />
            <p className="text-[13px] text-gray-700">
              {t('hop.noContentAvailable')}
            </p>
            <Button
              variant="primary"
              size="sm"
              icon={RefreshCw}
              onClick={handleRefresh}
            >
              {t('buttons.refresh')}
            </Button>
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
      {pageAlert && (
        <InlineAlert
          variant="error"
          message={pageAlert}
          onDismiss={() => setPageAlert(null)}
        />
      )}

      {!isFullscreen && (
        <>
          {/* Breadcrumb */}
          <BackButton
            label={t('pipeline.backToPipelines')}
            onClick={navigateToPipelines}
          />

          {/* Title + action buttons */}
          {renderPageHeader()}
        </>
      )}

      {/* A booting workspace never mounts its iframe. A legacy one remains
          editable until the user confirms migration, then the handoff screen
          removes the iframe before the backend checkpoint can begin. */}
      <div className={isFullscreen ? 'contents' : 'flex flex-row gap-3'}>
        <div
          className={
            isFullscreen ? 'flex-1 relative' : 'relative flex-1 min-w-0'
          }
        >
          {migrationHandoff === 'outcome_unknown' ||
          migrationIsActive ||
          migrationOutcomeUnknown ||
          (migrationHandoff !== 'editing' &&
            wsState === 'migration_required') ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-amber-300 bg-amber-50 px-6 py-12 text-center text-amber-900">
              <PageLoader />
              <p className="text-[13px]">
                {migrationHandoff === 'outcome_unknown' ||
                migrationOutcomeUnknown
                  ? t('hop.migration.outcomeUnknown')
                  : t('hop.migration.upgrading')}
              </p>
              {(migrationHandoff === 'outcome_unknown' ||
                migrationOutcomeUnknown) && (
                <button
                  onClick={handleWorkspaceRetry}
                  disabled={isRetryingWorkspace}
                  className="flex items-center gap-2 h-8 px-4 rounded-[8px] bg-amber-700 text-[13px] text-white transition-colors hover:bg-amber-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('hop.migration.checkStatus')}
                </button>
              )}
            </div>
          ) : (wsState === 'running' || wsState === 'migration_required') &&
            securedIframeUrl ? (
            <>
              {wsState === 'migration_required' && (
                <div className="absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-t-[14px] border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                  <span>{t('hop.migration.notice')}</span>
                  <button
                    onClick={handleWorkspaceMigration}
                    disabled={isMigrating}
                    className="h-8 rounded-[8px] bg-amber-700 px-3 text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isMigrating
                      ? t('hop.migration.upgrading')
                      : t('hop.migration.action')}
                  </button>
                </div>
              )}
              {iframeLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-[14px] z-10">
                  <div className="flex flex-col items-center gap-3">
                    <PageLoader />
                    <p className="text-[13px] text-gray-500">
                      {t('common.loading')}
                    </p>
                  </div>
                </div>
              )}
              <iframe
                ref={iframeRef}
                src={securedIframeUrl}
                className={
                  isFullscreen
                    ? 'w-full h-full border-none'
                    : 'w-full rounded-[14px] border border-gray-200'
                }
                style={
                  isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
                }
                onLoad={() => {
                  setIframeLoading(false);
                  synchronizeIframeViewport();
                }}
                title={name}
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
              />
            </>
          ) : awaitingProxySession ? (
            /* workspace is running but the browser cannot mount its iframe
               until the HttpOnly proxy session cookie is issued */
            <div
              className={
                isFullscreen
                  ? 'flex flex-col items-center justify-center w-full h-full bg-gray-50 gap-3'
                  : 'flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-[14px] gap-3'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
            >
              <PageLoader />
              <p className="text-[13px] text-gray-500">{t('common.loading')}</p>
            </div>
          ) : wsState === 'starting' ? (
            /* workspace is booting — honest progress instead of a dead spinner */
            <div
              className={
                isFullscreen
                  ? 'flex flex-col items-center justify-center w-full h-full bg-gray-50 gap-4'
                  : 'flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-[14px] gap-4'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
            >
              <PageLoader />
              <p className="text-[16px] font-medium text-gray-900">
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
                        <CheckCircle2 className="w-4 h-4 text-primary" />
                      ) : (
                        <div
                          className={`w-4 h-4 rounded-full border-2 ${
                            active
                              ? 'border-primary animate-pulse'
                              : 'border-gray-300'
                          }`}
                        />
                      )}
                      <span
                        className={`text-[13px] ${
                          active
                            ? 'text-gray-900 font-medium'
                            : done
                              ? 'text-primary'
                              : 'text-gray-400'
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[13px] text-gray-500">
                {t('hop.starting.elapsedLabel')}: {formatElapsed(elapsed)}
              </p>
              <p className="text-[13px] text-gray-400 max-w-md text-center px-6">
                {t('hop.starting.note')}
              </p>
            </div>
          ) : wsState === 'queued' ? (
            /* all workspace slots are busy — show the position, update live */
            <div
              className={
                isFullscreen
                  ? 'flex flex-col items-center justify-center w-full h-full bg-gray-50 gap-4'
                  : 'flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-[14px] gap-4'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
            >
              <div className="w-12 h-12 bg-primary-100 rounded-full flex items-center justify-center">
                <Hourglass className="w-6 h-6 text-primary" />
              </div>
              <p className="text-[16px] font-medium text-gray-900">
                {t('hop.waitingInQueueMessageTitle')}
              </p>
              <p className="text-[13px] text-gray-500 max-w-md text-center px-6">
                {t('hop.waitingInQueueMessageDescription')}
              </p>
              {queuePosition ? (
                <p className="text-[14px] font-medium text-primary">
                  {t('hop.queuePosition', { position: queuePosition })}
                </p>
              ) : null}
            </div>
          ) : wsState === 'error' ? (
            /* provisioning failed — say so and offer a retry */
            <div
              className={
                isFullscreen
                  ? 'flex flex-col items-center justify-center w-full h-full bg-gray-50 gap-4'
                  : 'flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-[14px] gap-4'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
            >
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-red-500" />
              </div>
              <p className="text-[14px] font-medium text-gray-700">
                {t('hop.startFailed')}
              </p>
              {workspace?.message ? (
                <p className="text-[13px] text-gray-500 max-w-md text-center px-6">
                  {workspace.message}
                </p>
              ) : null}
              <Button
                variant="primary"
                size="lg"
                icon={RefreshCw}
                onClick={handleWorkspaceRetry}
                disabled={isRetryingWorkspace}
                className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-primary hover:bg-primary-hover text-[14px] text-white transition-colors"
              >
                {t('hop.retry')}
              </Button>
            </div>
          ) : (
            <div
              className={
                isFullscreen
                  ? 'flex flex-col items-center justify-center w-full h-full bg-gray-50'
                  : 'flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-[14px] gap-4'
              }
              style={
                isFullscreen ? undefined : { height: 'calc(100vh - 220px)' }
              }
            >
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-red-500" />
              </div>
              <p className="text-[14px] font-medium text-gray-700">
                {t('hop.noContentAvailable')}
              </p>
              {!isFullscreen && (
                <div className="flex gap-3">
                  <Button
                    variant="primary"
                    size="lg"
                    icon={RefreshCw}
                    onClick={handleRefresh}
                  >
                    {t('buttons.refresh')}
                  </Button>
                  <BackButton
                    label={t('pipeline.backToPipelines')}
                    onClick={navigateToPipelines}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {!isFullscreen && <PipelineChecksPanel name={name} testRun={testRun} />}
      </div>

      {!isFullscreen && <PipelineTestResult testRun={testRun} />}

      {/* Fullscreen floating toolbar */}
      {isFullscreen && (
        <div className="absolute bottom-6 left-6 flex flex-wrap items-center gap-2 z-[10000]">
          <Button
            variant="primary"
            size="lg"
            icon={CheckCircle2}
            onClick={handleValidate}
            disabled={pipelineLoading || isValidating || !data}
            className="shadow-md"
          >
            {isValidating ? t('common.validating') : t('common.validate')}
          </Button>

          <Button
            variant="neutral"
            size="lg"
            icon={RefreshCw}
            onClick={handleRefresh}
            className="bg-white/90 shadow-md backdrop-blur-sm"
          >
            {t('buttons.refresh')}
          </Button>

          <BackButton
            label={t('pipeline.backToPipelines')}
            onClick={navigateToPipelines}
            className="h-[40px] px-5 rounded-[10px] bg-white/90 hover:!text-primary-hover border border-gray-200 shadow-md backdrop-blur-sm"
          />

          <Button
            variant="neutral"
            size="lg"
            icon={Minimize2}
            onClick={() => setIsFullscreen(false)}
            className="bg-secondary-900/90 text-white shadow-md backdrop-blur-sm hover:bg-secondary-900 hover:text-white"
          >
            {t('buttons.close')}
          </Button>
        </div>
      )}

      {validatedPipeline !== null && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('pipeline.toast.pipelineValidatedTitle')}
          message={t('pipeline.toast.pipelineValidated')}
          detail={validatedPipeline || undefined}
          confirmLabel={t('buttons.close')}
          onClose={() => setValidatedPipeline(null)}
        />
      )}
    </div>
  );
};
