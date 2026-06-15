import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';
import { inter } from '@/lib/typography';

const Footer: React.FC = () => {
  const { t } = useTranslation();

  return (
    <footer
      className={`${inter.className} bg-white py-2 md:py-2 sticky bottom-0 w-full z-0 shadow-md border-t border-gray-100`}
    >
      <div className="container mx-auto max-w-screen-lg px-4">
        <div className="flex items-center justify-between flex-wrap gap-y-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] md:text-xs text-blue-500">
            <Link
              href="/footer/learn-more"
              className="hover:text-blue-600 whitespace-nowrap"
            >
              {t('footer.learnMore')}
            </Link>
            <Link
              href="/footer/privacy"
              className="hover:text-blue-600 whitespace-nowrap"
            >
              {t('footer.privacy')}
            </Link>
            <Link
              href="/footer/terms-of-service"
              className="hover:text-blue-600 whitespace-nowrap"
            >
              {t('footer.termsOfService')}
            </Link>
            <Link
              href="/footer/business-agreement"
              className="hover:text-blue-600 whitespace-nowrap"
            >
              {t('footer.businessAgreement')}
            </Link>
          </div>
          <div className="shrink-0">
            <Image
              src="/speedymesh/speedymesh.png"
              width={120}
              height={120}
              alt="SpeedyMesh"
              className="w-[120px] md:w-[230px] h-auto opacity-90 hover:opacity-100 transition-opacity"
            />
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
