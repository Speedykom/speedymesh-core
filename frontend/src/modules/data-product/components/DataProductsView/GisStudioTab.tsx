import { useEffect, useMemo, useRef, useState } from 'react';
import { Map, Maximize2, Minimize2, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { getPublicEnv } from '@/common/config/public-env';
import Button from '@/common/components/ui/Button';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import {
  type GISEmbedToken,
  type GISProductMap,
  useCreateGISEmbedTokenMutation,
  useGetGISProductMapsQuery,
} from '@/modules/data-product/data-product';

interface EmbedMount {
  destroy: () => void;
}

interface EmbedSDK {
  mount: (
    container: HTMLElement,
    options: {
      mapId: string;
      fetchToken: (signal?: AbortSignal) => Promise<GISEmbedToken>;
      height: 'large';
      origin: string;
    }
  ) => EmbedMount;
}

interface TokenRequest {
  unwrap: () => Promise<GISEmbedToken>;
  abort: () => void;
}

interface MapsQuery {
  currentData?: { maps: GISProductMap[] };
  isLoading: boolean;
  error?: unknown;
  refetch: () => void;
}

type EmbedSDKLoader = (url: string) => Promise<unknown>;

const loadEmbedSDK: EmbedSDKLoader = (url) =>
  import(/* webpackIgnore: true */ url) as Promise<unknown>;

const configuredOrigin = (): string | null => {
  const value = getPublicEnv('NEXT_PUBLIC_GIS_STUDIO_URL')?.replace(/\/+$/, '');
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === value ? value : null;
  } catch {
    return null;
  }
};

export default function GisStudioTab({
  dataProductId,
  loadSDK = loadEmbedSDK,
}: {
  dataProductId: string;
  loadSDK?: EmbedSDKLoader;
}) {
  const { t } = useTranslation();
  const origin = useMemo(configuredOrigin, []);
  const query = useGetGISProductMapsQuery(dataProductId) as MapsQuery;
  const [createEmbedToken] = useCreateGISEmbedTokenMutation() as unknown as [
    (mapId: string) => TokenRequest,
  ];
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<EmbedMount | null>(null);

  // Full screen works like the Hop editor: Escape leaves it and the page underneath does not scroll.
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('overflow-hidden');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('overflow-hidden');
    };
  }, [isFullscreen]);

  // Leave full screen whenever the overlay would show nothing, or the page would stay locked.
  const mapCount = query.currentData?.maps?.length ?? 0;
  useEffect(() => {
    if (!selectedMapId || embedFailed || query.error || mapCount === 0)
      setIsFullscreen(false);
  }, [selectedMapId, embedFailed, query.error, mapCount]);

  useEffect(() => {
    setSelectedMapId(null);
    setEmbedFailed(false);
    mountedRef.current?.destroy();
    mountedRef.current = null;
  }, [dataProductId]);

  useEffect(() => {
    if (!query.error) return;
    setSelectedMapId(null);
    mountedRef.current?.destroy();
    mountedRef.current = null;
  }, [query.error]);

  useEffect(() => {
    mountedRef.current?.destroy();
    mountedRef.current = null;
    if (!selectedMapId || !origin || !containerRef.current) return;

    let cancelled = false;
    const mount = async () => {
      try {
        const sdkUrl = `${origin}/sdk/embed.js`;
        const loaded = await loadSDK(sdkUrl);
        if (
          cancelled ||
          !loaded ||
          typeof loaded !== 'object' ||
          typeof (loaded as Partial<EmbedSDK>).mount !== 'function' ||
          !containerRef.current
        ) {
          if (!cancelled) setEmbedFailed(true);
          return;
        }
        const sdk = loaded as EmbedSDK;
        mountedRef.current = sdk.mount(containerRef.current, {
          mapId: selectedMapId,
          height: 'large',
          origin,
          fetchToken: async (signal) => {
            const request = createEmbedToken(selectedMapId);
            const abort = () => request.abort();
            signal?.addEventListener('abort', abort, { once: true });
            try {
              if (signal?.aborted) request.abort();
              return await request.unwrap();
            } finally {
              signal?.removeEventListener('abort', abort);
            }
          },
        });
      } catch {
        if (!cancelled) setEmbedFailed(true);
      }
    };
    void mount();

    return () => {
      cancelled = true;
      mountedRef.current?.destroy();
      mountedRef.current = null;
    };
  }, [createEmbedToken, embedFailed, loadSDK, origin, selectedMapId]);

  const unavailable = !origin || Boolean(query.error) || embedFailed;
  if (unavailable) {
    return (
      <ErrorState
        title={t('dataProductDetails.gisStudio.unavailable')}
        onRetry={() => {
          setEmbedFailed(false);
          query.refetch();
        }}
        retryLabel={t('buttons.retry')}
      />
    );
  }

  if (query.isLoading && !query.currentData) {
    return (
      <div className="flex justify-center py-20">
        <PageLoader />
      </div>
    );
  }

  const maps = query.currentData?.maps ?? [];
  const createMap = () => {
    window.open(
      `${origin}/?product=${encodeURIComponent(dataProductId)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <section className="flex flex-col gap-4">
      <p className="text-sm text-tremor-content">
        {t('dataProductDetails.gisStudio.supportingText')}
      </p>
      {maps.length === 0 ? (
        <EmptyState
          icon={Map}
          title={t('dataProductDetails.gisStudio.emptyTitle')}
        >
          <Button variant="primary" icon={Plus} onClick={createMap}>
            {t('dataProductDetails.gisStudio.createMap')}
          </Button>
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {maps.map((map) => (
              <button
                key={map.map_id}
                type="button"
                onClick={() => {
                  setEmbedFailed(false);
                  setSelectedMapId(map.map_id);
                }}
                className={`rounded-xl border bg-white p-4 text-left transition-colors hover:border-primary ${
                  selectedMapId === map.map_id
                    ? 'border-primary ring-1 ring-primary'
                    : 'border-tremor-border'
                }`}
              >
                <span className="block text-sm font-medium text-tremor-content-strong">
                  {map.title}
                </span>
              </button>
            ))}
          </div>
          {selectedMapId ? (
            <div
              role={isFullscreen ? 'dialog' : undefined}
              aria-modal={isFullscreen ? true : undefined}
              aria-label={
                isFullscreen ? t('dataProductDetails.gisStudio.tab') : undefined
              }
              className={
                isFullscreen
                  ? 'fixed inset-0 z-[9999] flex h-screen w-screen flex-col bg-white'
                  : 'flex flex-col gap-2'
              }
            >
              {isFullscreen ? (
                <div className="absolute bottom-4 left-4 z-10">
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
              ) : (
                <div className="flex justify-end">
                  <Button
                    variant="neutral"
                    icon={Maximize2}
                    onClick={() => setIsFullscreen(true)}
                  >
                    {t('dataProductDetails.gisStudio.openFullScreen')}
                  </Button>
                </div>
              )}
              {/* The same element in both modes, so switching never remounts the embedded map. */}
              <div
                key="gis-embed"
                ref={containerRef}
                className={
                  isFullscreen
                    ? 'min-h-0 flex-1 bg-white [&>iframe]:!h-full'
                    : 'overflow-hidden rounded-xl border border-tremor-border bg-white'
                }
              />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
