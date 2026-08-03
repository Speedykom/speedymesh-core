import React from 'react';
import { Lock, Clock, Eye, Database } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import EntityCard from '@/common/components/ui/EntityCard';

interface CatalogCardProps {
  productId: string;
  name: string;
  purpose?: string;
  ownerName: string;
  teamName?: string;
  domainName?: string;
  formattedUpdate: string | null;
  version?: string;
  scheduleInterval?: string;
  tagNames: string[];
  accessType?: string;
  enablePreview?: boolean;
  hasFullAccess: boolean;
  isPending: boolean;
  viewOnly: boolean;
  onRequestAccess: () => void;
  variant?: 'grid' | 'list';
}

export default function CatalogCard({
  productId,
  name,
  purpose,
  ownerName,
  teamName,
  domainName,
  formattedUpdate,
  version,
  scheduleInterval,
  tagNames,
  accessType,
  enablePreview,
  hasFullAccess,
  isPending,
  viewOnly,
  onRequestAccess,
  variant = 'grid',
}: CatalogCardProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const isLocked = (accessType !== 'public' || viewOnly) && !hasFullAccess;

  const titleBadges = (
    <>
      {isLocked && (
        <span className="flex items-center gap-1 text-[12px] px-2.5 py-1 rounded-full font-medium bg-[#fffbeb] text-[#bb4d00] whitespace-nowrap">
          <Lock className="w-3 h-3" />
          {t('dataCatalog.locked')}
        </span>
      )}
      {enablePreview && (
        <span className="flex items-center gap-1 text-[12px] px-2.5 py-1 rounded-full font-medium bg-[#eff6f5] text-[#56a09a] border border-[#ccede9] whitespace-nowrap">
          <Eye className="w-3 h-3" />
          {t('dataCatalog.preview')}
        </span>
      )}
    </>
  );

  const gridMetadata = [
    { label: t('dataCatalog.owner'), value: ownerName },
    ...(teamName ? [{ label: t('dataCatalog.team'), value: teamName }] : []),
    ...(domainName ? [{ label: t('dataCatalog.domain'), value: domainName }] : []),
    ...(formattedUpdate
      ? [{ label: t('dataCatalog.updated'), value: formattedUpdate }]
      : []),
    ...(version ? [{ label: t('dataCatalog.version'), value: version }] : []),
    ...(scheduleInterval
      ? [{ label: t('dataCatalog.schedule'), value: scheduleInterval }]
      : []),
    ...(tagNames.length > 0
      ? [
          {
            label: t('dataCatalog.tagsLabel', { defaultValue: 'Tags' }),
            value: (
              <span className="flex flex-wrap gap-1">
                {tagNames.slice(0, 2).map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-full text-[12px] bg-[#eff6f5] text-[#56a09a] font-medium"
                  >
                    {tag}
                  </span>
                ))}
                {tagNames.length > 2 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[12px] bg-[#f3f4f6] text-[#6b7280] font-medium">
                    +{tagNames.length - 2} more
                  </span>
                )}
              </span>
            ),
          },
        ]
      : []),
  ];

  const listMetadata = [
    { label: t('dataCatalog.owner'), value: ownerName },
    ...(teamName ? [{ label: t('dataCatalog.team'), value: teamName }] : []),
    ...(domainName ? [{ label: t('dataCatalog.domain'), value: domainName }] : []),
    ...(formattedUpdate
      ? [{ label: t('dataCatalog.updated'), value: formattedUpdate }]
      : []),
  ];

  const metadata = variant === 'list' ? listMetadata : gridMetadata;

  let secondaryAction: React.ReactNode;

  if (hasFullAccess) {
    secondaryAction = (
      <button
        onClick={() => router.push(`/data-products/${productId}?from=catalog`)}
        className="flex-1 flex items-center justify-center gap-2 h-[42px] rounded-[8px] bg-[#56a09a] text-white text-[14px] font-medium hover:bg-[#4a908a] transition-colors"
      >
        <Eye className="w-4 h-4" />
        {t('dataCatalog.viewProduct')}
      </button>
    );
  } else if (isPending) {
    secondaryAction = (
      <button
        disabled
        className="flex-1 flex items-center justify-center gap-1.5 h-[42px] rounded-[8px] bg-orange-50 text-orange-600 border border-orange-200 cursor-default text-[14px] font-medium"
      >
        <Clock className="w-3.5 h-3.5" />
        {t('dataCatalog.requestPending')}
      </button>
    );
  } else if (viewOnly) {
    secondaryAction = (
      <div className="flex-1 flex gap-2">
        <button
          onClick={() => router.push(`/data-products/${productId}?from=catalog`)}
          className="flex items-center justify-center w-[42px] h-[42px] rounded-[8px] border border-[#e5e7eb] text-[#6b7280] hover:bg-[#f9fafb] hover:text-[#374151] transition-colors shrink-0"
          title={t('dataCatalog.viewPreview')}
        >
          <Eye className="w-4 h-4" />
        </button>
        <button
          onClick={onRequestAccess}
          className="flex-1 flex items-center justify-center gap-2 h-[42px] rounded-[8px] border border-[#56a09a] text-[#56a09a] bg-transparent text-[14px] font-medium hover:bg-[#eff6f5] transition-colors"
        >
          <Lock className="w-3.5 h-3.5" />
          {t('dataCatalog.requestAccess')}
        </button>
      </div>
    );
  } else {
    secondaryAction = (
      <button
        onClick={onRequestAccess}
        className="flex-1 flex items-center justify-center gap-2 h-[42px] rounded-[8px] border border-[#56a09a] text-[#56a09a] bg-transparent text-[14px] font-medium hover:bg-[#eff6f5] transition-colors"
      >
        <Lock className="w-3.5 h-3.5" />
        {t('dataCatalog.requestAccess')}
      </button>
    );
  }

  return (
    <EntityCard
      variant={variant}
      typeBadge={{
        icon: <Database className="w-3.5 h-3.5" />,
        label: t('dataCatalog.typeBadge', { defaultValue: 'Data Product' }),
      }}
      title={name}
      titleBadges={titleBadges}
      metadata={metadata}
      secondaryAction={secondaryAction}
    >
      {purpose && variant === 'grid' && (
        <p className="text-[12px] text-[#6b7280] leading-[1.5] line-clamp-2">
          {purpose}
        </p>
      )}
    </EntityCard>
  );
}
