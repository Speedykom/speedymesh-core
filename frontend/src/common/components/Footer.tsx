import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';

const Footer: React.FC = () => {
  // const currentYear = new Date().getFullYear();
  const { t } = useTranslation();

  return (
    <footer className="bg-white py-4 sticky bottom-0 w-full z-50">
      <div className="container mx-auto max-w-screen-lg">
        <div className="px-4 flex flex-col md:flex-row items-center justify-between text-gray-600">
          <div className="mb-4 md:mb-0 flex flex-col md:flex-row space-y-2 md:space-y-0 md:space-x-4">
            <ul className="mb-4 md:mb-0 flex space-x-4">
              <li>
                <Link
                  href="/footer/learn-more"
                  className="text-primary text-xs"
                >
                  {t('footer.learnMore')}
                </Link>
              </li>
              <li>
                <Link href="/footer/privacy" className="text-primary text-xs">
                  {t('footer.privacy')}
                </Link>
              </li>
              <li>
                <Link
                  href="/footer/terms-of-service"
                  className="text-primary text-xs"
                >
                  {t('footer.termsOfService')}
                </Link>
              </li>
              <li>
                <Link
                  href="/footer/business-agreement"
                  className="text-primary text-xs"
                >
                  {t('footer.businessAgreement')}
                </Link>
              </li>
            </ul>
          </div>
          {/* <div className="text-xs text-gray-500">
            &copy; {currentYear} SPEEDYMESH. {t('footer.allRightsReserved')}
          </div> */}
          <Image src={'/speedymesh/speedymesh.png'} width={230} height={230} alt="SpeedyMesh" />
        </div>
      </div>
    </footer>
  );
};

export default Footer;
