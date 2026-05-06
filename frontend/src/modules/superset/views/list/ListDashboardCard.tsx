import { Card, Subtitle } from '@tremor/react';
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
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import {
  User2,
  Clock,
  CalendarDays,
  Globe,
  ArrowUpRight,
  Edit,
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
  const [addFavorite] = useAddDashboardToFavoritesMutation();
  const [removeFavorite] = useRemoveDashboardFromFavoritesMutation();
  const router = useRouter();
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);

  var { data: favoriteStatus, refetch: refetchFavouriteDashboards } =
    useGetFavoriteDashboardsQuery(data?.id ? [Number(data.id)] : skipToken);
  const [fetchThumbnail, { data: fetchedThumbnail }] =
    useLazyGetDashboardThumbnailQuery();

  useEffect(() => {
    if (data?.id) {
      fetchThumbnail(data.id);
    }
  }, [data?.id, fetchThumbnail]);

  useEffect(() => {
    if (fetchedThumbnail) {
      setThumbnailUrl(fetchedThumbnail);
    }
  }, [fetchedThumbnail]);

  const getIsFavorite = (id: number) => {
    return favoriteStatus?.result.find(
      (fav: FavoriteDashboardResult) => fav.id === id
    )?.value;
  };

  useEffect(() => {
    if (data?.id && favoriteStatus?.result) {
      const isFavorite = getIsFavorite(Number(data.id));
      onFavoriteStatusChange?.(data.id, isFavorite || false);
    }
  }, [data?.id, favoriteStatus?.result, onFavoriteStatusChange]);

  const toggleFavorite = async (dashboardId: number) => {
    const isFavorite = getIsFavorite(dashboardId);
    if (isFavorite) {
      await removeFavorite(dashboardId);
      refetchFavouriteDashboards();
    } else {
      await addFavorite(dashboardId);
      refetchFavouriteDashboards();
    }
  };

  const embedDashboard = (id: number) => {
    if (!Number.isFinite(id)) return;
    router.push(`/dashboards/${id}`);
  };

  const ownersList =
    data?.owners?.map((o) => `${o.first_name} ${o.last_name}`).join(', ') ||
    t('dashboardFeature.notAvailable');

  const isFavorite = getIsFavorite(Number(data?.id));
  if (showOnlyFavorites && !isFavorite) {
    return null;
  }

  return (
    <Card
      className="group relative bg-white rounded-2xl shadow-sm hover:shadow-lg transition-shadow duration-300 ease-out overflow-hidden cursor-pointer border border-gray-200/60 flex flex-col h-full hover:border-primary/20" // Reduced transition duration, removed transform
      onClick={() => embedDashboard(Number(data?.id))}
    >
      <div className="relative w-full h-40 bg-gradient-to-br from-gray-50 to-gray-100 flex justify-center items-center overflow-hidden rounded-t-2xl">
        <img
          className="object-cover w-full h-full transition-transform duration-300" // Reduced transition, removed brightness
          src={thumbnailUrl ?? '/dashboard-card-fallback.svg'}
          alt={`Thumbnail for ${data?.dashboard_title || 'dashboard'}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
        <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <div className="bg-white/95 backdrop-blur-sm rounded-full p-2 shadow-lg border border-gray-200/20">
            <ArrowUpRight className="h-4 w-4 text-primary" />
          </div>
        </div>

        {showOnlyFavorites && isFavorite && (
          <div className="absolute top-4 left-4 bg-yellow-400/90 backdrop-blur-sm text-white px-2 py-1 rounded-full text-xs font-semibold shadow-lg border border-yellow-300/20">
            <div className="flex items-center gap-1">
              <StarSolid className="w-3 h-3 text-white" />
              <span>{t('dashboardFeature.favorite')}</span>
            </div>
          </div>
        )}

        <div
          className={`absolute top-4 ${showOnlyFavorites && isFavorite ? 'right-16' : 'left-4'}`}
        >
          {data?.published ? (
            <div className="bg-primary/90 backdrop-blur-sm text-white px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg border border-primary/20">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                {t('dashboardFeature.published')}
              </div>
            </div>
          ) : (
            <div className="bg-gray-600/90 backdrop-blur-sm text-white px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg border border-gray-500/20">
              <div className="flex items-center gap-1.5">
                <Edit className="w-3 h-3" />
                {t('dashboardFeature.draft')}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 flex flex-col flex-grow justify-between">
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 pr-3">
            <Subtitle className="text-lg font-bold text-gray-900 leading-tight mb-1 group-hover:text-primary transition-colors duration-300">
              {data?.dashboard_title}
            </Subtitle>
            <div className="w-8 h-0.5 bg-primary/20 rounded-full group-hover:bg-primary/40 transition-colors duration-300"></div>
          </div>
          <button
            aria-label={
              isFavorite
                ? t('dashboardFeature.removeFromFavorites')
                : t('dashboardFeature.addToFavorites')
            }
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(Number(data?.id));
            }}
            className={`p-2 rounded-xl transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-primary/20 flex-shrink-0 group/btn ${
              isFavorite ? 'hover:bg-yellow-50' : 'hover:bg-primary/10'
            }`}
          >
            {getIsFavorite(Number(data?.id)) ? (
              <StarSolid className="h-6 w-6 text-yellow-500 drop-shadow-sm" />
            ) : (
              <StarOutline className="h-6 w-6 text-gray-400 group-hover/btn:text-yellow-400 transition-colors duration-200" /> // Removed scale animation
            )}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-sm text-gray-600 mt-auto">
          {data?.created_on_delta_humanized && (
            <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 transition-colors duration-200">
              <div className="p-1 bg-primary/10 rounded-md">
                <CalendarDays className="h-3 w-3 text-primary" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-gray-500 font-medium">
                  {t('dashboardFeature.created')}
                </div>
                <div className="text-xs font-semibold text-gray-800 truncate">
                  {data.created_on_delta_humanized}
                </div>
              </div>
            </div>
          )}
          {data?.changed_on_delta_humanized && (
            <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 transition-colors duration-200">
              <div className="p-1 bg-blue-100 rounded-md">
                <Clock className="h-3 w-3 text-blue-600" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-gray-500 font-medium">
                  {t('dashboardFeature.updatedAgo')}
                </div>
                <div className="text-xs font-semibold text-gray-800 truncate">
                  {data.changed_on_delta_humanized}
                </div>
              </div>
            </div>
          )}
          {data?.changed_by_name && (
            <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 transition-colors duration-200">
              <div className="p-1 bg-green-100 rounded-md">
                <User2 className="h-3 w-3 text-green-600" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-gray-500 font-medium">
                  {t('dashboardFeature.changedBy')}
                </div>
                <div className="text-xs font-semibold text-gray-800 truncate">
                  {data.changed_by_name}
                </div>
              </div>
            </div>
          )}
          {data?.owners && data.owners.length > 0 && (
            <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 transition-colors duration-200">
              <div className="p-1 bg-purple-100 rounded-md">
                <User2 className="h-3 w-3 text-purple-600" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-gray-500 font-medium">
                  {t('dashboardFeature.owners')}
                </div>
                <div className="text-xs font-semibold text-gray-800 truncate">
                  {ownersList}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-gray-400" />
            <span className="text-xs text-gray-500">
              {t('dashboardFeature.status')} :{' '}
            </span>
            {data?.published ? (
              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-primary text-primary-foreground">
                {t('dashboardFeature.published')}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-gray-100 text-gray-800">
                {t('dashboardFeature.draft')}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              embedDashboard(Number(data?.id));
            }}
            className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-primary/10 focus:outline-none focus:ring-2 focus:ring-primary/20"
            aria-label={t('dashboardFeature.viewBtn')}
          >
            <ArrowUpRight className="h-4 w-4 text-primary" />
            <span className="text-xs font-medium text-primary">
              {t('dashboardFeature.viewBtn')}
            </span>
          </button>
        </div>
      </div>
    </Card>
  );
};

export { ListDashboardCard };
