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
import getConfig from 'next/config';
import { useEffect, useState } from 'react';
import {
  ExternalLink,
  User2,
  Clock,
  CalendarDays,
  LayoutDashboard,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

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
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();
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
      const isFav = getIsFavorite(Number(data.id));
      onFavoriteStatusChange?.(data.id, isFav || false);
    }
  }, [data?.id, favoriteStatus?.result]);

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

  return (
    <div className="group relative bg-white rounded-2xl border border-gray-100 flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:border-teal-200/60 hover:-translate-y-0.5">
      {/* ── Thumbnail hero ── */}
      <div
        className="relative h-44 overflow-hidden bg-gradient-to-br from-teal-50 to-gray-100 cursor-pointer"
        onClick={() =>
          window.open(
            `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/superset/dashboard/${data?.id}/`,
            '_blank'
          )
        }
      >
        <img
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          src={thumbnailUrl ?? '/dashboard-card-fallback.svg'}
          alt={data?.dashboard_title || 'dashboard'}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src =
              '/dashboard-card-fallback.svg';
          }}
        />
        {/* bottom gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none" />

        {/* top-left: status badge */}
        <div className="absolute top-3 left-3">
          {data?.published ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/90 backdrop-blur-sm text-emerald-700 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {t('dashboardFeature.published')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/90 backdrop-blur-sm text-gray-500 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
              {t('dashboardFeature.draft')}
            </span>
          )}
        </div>

        {/* top-right: favorite */}
        <button
          onClick={(e) => toggleFavorite(e, Number(data?.id))}
          className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-sm shadow-sm transition-colors ${
            isFavorite
              ? 'bg-yellow-400/90 hover:bg-yellow-400'
              : 'bg-white/90 hover:bg-white text-gray-400 hover:text-yellow-400'
          }`}
        >
          {isFavorite ? (
            <StarSolid className="w-4 h-4 text-white" />
          ) : (
            <StarOutline className="w-4 h-4" />
          )}
        </button>

        {/* hover: view hint */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
          <div className="bg-white/90 backdrop-blur-sm rounded-xl px-4 py-2 flex items-center gap-2 shadow-lg text-teal-700 text-[13px] font-semibold">
            <ExternalLink className="w-4 h-4" />
            {t('dashboardFeature.viewBtn')}
          </div>
        </div>
      </div>

      {/* ── Card body ── */}
      <div className="px-5 pt-4 pb-2 flex flex-col gap-3 flex-1">
        {/* type chip */}
        <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-teal-50 border border-teal-100 text-teal-700">
          <LayoutDashboard className="w-3 h-3" />
          <span className="text-[11px] font-semibold tracking-wide uppercase">
            Dashboard
          </span>
        </div>

        {/* title */}
        <h3
          className="text-[16px] font-bold leading-snug text-gray-900 line-clamp-2 cursor-pointer hover:text-teal-700 transition-colors"
          title={data?.dashboard_title}
          onClick={() =>
            window.open(
              `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/superset/dashboard/${data?.id}/`,
              '_blank'
            )
          }
        >
          {data?.dashboard_title}
        </h3>

        {/* accent bar */}
        <div className="w-8 h-0.5 rounded-full bg-teal-400/40 group-hover:w-16 group-hover:bg-teal-400 transition-all duration-500" />

        {/* meta */}
        <div className="space-y-2">
          {data?.owners && data.owners.length > 0 && (
            <div className="flex items-center gap-2 text-[13px] text-gray-500">
              <User2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <span className="truncate">{ownerName}</span>
            </div>
          )}
          {data?.changed_on_delta_humanized && (
            <div className="flex items-center gap-2 text-[13px] text-gray-500">
              <Clock className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <span>
                {t('dashboardFeature.updatedAgo')}{' '}
                {data.changed_on_delta_humanized}
              </span>
            </div>
          )}
          {data?.created_on_delta_humanized && (
            <div className="flex items-center gap-2 text-[13px] text-gray-500">
              <CalendarDays className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <span>
                {t('dashboardFeature.created')}{' '}
                {data.created_on_delta_humanized}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="px-5 pb-5 pt-3 mt-auto">
        <button
          onClick={() =>
            window.open(
              `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/superset/dashboard/${data?.id}/`,
              '_blank'
            )
          }
          className="w-full flex items-center justify-center gap-2 h-9 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          {t('dashboardFeature.viewBtn')}
        </button>
      </div>
    </div>
  );
};

export { ListDashboardCard };
