import {
  useAddDashboardToFavoritesMutation,
  useLazyGetDashboardThumbnailQuery,
  useGetFavoriteDashboardsQuery,
  useRemoveDashboardFromFavoritesMutation,
} from '../../superset';
import type { FavoriteDashboardResult } from '../../interface';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { StarIcon as StarOutline } from '@heroicons/react/24/outline';
import { skipToken } from '@reduxjs/toolkit/dist/query';
import { getPublicEnv } from '@/common/config/public-env';
import { useEffect, useState } from 'react';
import { Eye, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EntityCard from '@/common/components/ui/EntityCard';
import { useRouter } from 'next/router';
import { Status } from '@/common/components/ui/Status';
import {
  dateLocale as toDateLocale,
  localizeHumanizedAge,
} from '@/common/utils/datetime';

const FALLBACK_THUMBNAIL = '/dashboard-card-fallback.svg';

interface DashboardCardData {
  id: string;
  dashboard_title: string;
  changed_on_delta_humanized?: string;
  changed_by_name?: string;
  owners?: Array<{ first_name: string; last_name: string }>;
  thumbnail_url?: string;
  published?: boolean;
  status?: string;
  created_on_delta_humanized?: string;
}

const ListDashboardCard = ({
  data,
  showOnlyFavorites = false,
  onFavoriteStatusChange,
}: {
  data: DashboardCardData | undefined;
  showOnlyFavorites?: boolean;
  onFavoriteStatusChange?: (dashboardId: string, isFavorite: boolean) => void;
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const [addFavorite] = useAddDashboardToFavoritesMutation();
  const [removeFavorite] = useRemoveDashboardFromFavoritesMutation();
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);

  const { data: favoriteStatus, refetch: refetchFavouriteDashboards } =
    useGetFavoriteDashboardsQuery(data?.id ? [Number(data.id)] : skipToken);
  const [fetchThumbnail, { data: fetchedThumbnail }] =
    useLazyGetDashboardThumbnailQuery();

  useEffect(() => {
    if (data?.id) fetchThumbnail(data.id);
  }, [data?.id, fetchThumbnail]);

  useEffect(() => {
    if (fetchedThumbnail) setThumbnailUrl(fetchedThumbnail);
  }, [fetchedThumbnail]);

  const getIsFavorite = (id: number) =>
    favoriteStatus?.result.find((fav: FavoriteDashboardResult) => fav.id === id)
      ?.value;

  useEffect(() => {
    if (data?.id && favoriteStatus?.result) {
      const isFavorite =
        favoriteStatus.result.find(
          (favorite: FavoriteDashboardResult) => favorite.id === Number(data.id)
        )?.value ?? false;
      onFavoriteStatusChange?.(data.id, isFavorite);
    }
  }, [data?.id, favoriteStatus?.result, onFavoriteStatusChange]);

  const toggleFavorite = async (e: React.MouseEvent, dashboardId: number) => {
    e.stopPropagation();
    const isFav = getIsFavorite(dashboardId);
    if (isFav) {
      await removeFavorite(dashboardId);
    } else {
      await addFavorite(dashboardId);
    }
    refetchFavouriteDashboards();
  };

  const isFavorite = getIsFavorite(Number(data?.id));
  if (showOnlyFavorites && !isFavorite) return null;

  const ownerName =
    data?.owners?.map((o) => `${o.first_name} ${o.last_name}`).join(', ') ||
    t('dashboardFeature.notAvailable');

  const viewDashboard = () => router.push(`/dashboards/${data?.id}`);
  const supersetUrl = `${getPublicEnv('NEXT_PUBLIC_SUPERSET_URL')}/superset/dashboard/${data?.id}/`;
  const openInSuperset = () =>
    window.open(supersetUrl, '_blank', 'noopener,noreferrer');

  const hero = (
    <div
      className="relative h-44 overflow-hidden bg-gradient-to-br from-primary-50 to-gray-100 cursor-pointer group/hero"
      onClick={viewDashboard}
    >
      {/* The thumbnail is a runtime data URL returned by the authenticated API. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="w-full h-full object-cover transition-transform duration-500 group-hover/hero:scale-[1.04]"
        src={thumbnailUrl ?? FALLBACK_THUMBNAIL}
        alt={data?.dashboard_title || 'dashboard'}
        onError={(e) => {
          // Assigning src restarts the load, so a failing fallback must not be
          // re-assigned or the image retries without end (SPEED-1035).
          const img = e.currentTarget as HTMLImageElement;
          if (!img.src.endsWith(FALLBACK_THUMBNAIL))
            img.src = FALLBACK_THUMBNAIL;
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent pointer-events-none" />

      {/* Favorite star top-right */}
      <button
        onClick={(e) => toggleFavorite(e, Number(data?.id))}
        className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-sm shadow-sm transition-colors ${
          isFavorite
            ? 'bg-yellow-400/90 hover:bg-yellow-400'
            : 'bg-white/90 hover:bg-white text-gray-400 hover:text-yellow-400'
        }`}
        aria-label={
          isFavorite
            ? t('dashboardFeature.removeFromFavorites')
            : t('dashboardFeature.addToFavorites')
        }
      >
        {isFavorite ? (
          <StarSolid className="w-4 h-4 text-white" />
        ) : (
          <StarOutline className="w-4 h-4" />
        )}
      </button>

      {/* Hover: view hint */}
      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/hero:opacity-100 transition-opacity duration-300 pointer-events-none">
        <div className="bg-white/90 backdrop-blur-sm rounded-[8px] px-4 py-2 flex items-center gap-2 shadow-lg text-primary-hover text-[13px] font-semibold">
          <Eye className="w-4 h-4" />
          {t('dashboardFeature.viewBtn')}
        </div>
      </div>
    </div>
  );

  const metadata = [];
  if (data?.owners && data.owners.length > 0) {
    metadata.push({
      label: t('dashboardFeature.owner'),
      value: ownerName,
    });
  }
  if (data?.changed_on_delta_humanized) {
    metadata.push({
      label: t('dashboardFeature.updated'),
      value: localizeHumanizedAge(data.changed_on_delta_humanized, dateLocale),
    });
  }
  if (data?.created_on_delta_humanized) {
    metadata.push({
      label: t('dashboardFeature.created'),
      value: localizeHumanizedAge(data.created_on_delta_humanized, dateLocale),
    });
  }

  return (
    <EntityCard
      hero={hero}
      title={data?.dashboard_title || ''}
      status={
        <Status
          status={data?.published ? 'success' : 'draft'}
          label={
            data?.published
              ? t('dashboardFeature.published')
              : t('dashboardFeature.draft')
          }
        />
      }
      metadata={metadata}
      onClick={viewDashboard}
      primaryAction={{
        label: t('dashboardFeature.viewBtn'),
        icon: <Eye className="w-4 h-4" />,
        onClick: viewDashboard,
      }}
      secondaryAction={
        <button
          onClick={(e) => {
            e.stopPropagation();
            openInSuperset();
          }}
          title={t('dashboardFeature.openInSuperset')}
          aria-label={t('dashboardFeature.openInSuperset')}
          className="flex items-center justify-center gap-2 h-9 px-4 border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] hover:border-primary/40 text-[14px] font-medium rounded-[6px] transition-colors whitespace-nowrap"
        >
          <ExternalLink className="w-4 h-4" />
          {t('dashboardFeature.openInSuperset')}
        </button>
      }
    />
  );
};

export { ListDashboardCard };
