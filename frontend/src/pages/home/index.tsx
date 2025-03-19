import Image from 'next/image';
import {
  FaYoutube,
  FaLinkedin,
  FaInstagram,
  FaFacebookF,
  FaTwitter,
} from 'react-icons/fa';
import TopBar from '@/common/components/Dashboard/TopBar';
import { useMediaQuery } from 'react-responsive';
import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export default function Home() {
  const { t } = useTranslation();

  const sections = [
    {
      link: '/data-products',
      title: t('LandingPage.dataIntegrationTitle'),
      description: t('LandingPage.dataIntegrationDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
    {
      link: '/pipelines',
      title: t('LandingPage.capacityBuildingTitle'),
      description: t('LandingPage.capacityBuildingDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: true,
    },
    {
      link: '/dashboards',
      title: t('LandingPage.decisionMakingTitle'),
      description: t('LandingPage.decisionMakingDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
  ];

  const navItems = [
    t('LandingPage.navHome'),
    t('LandingPage.navSolutions'),
    t('LandingPage.navCommunity'),
    t('LandingPage.navResources'),
    t('LandingPage.navContact'),
  ];

  const [showMobileNav, setShowMobileNav] = useState(false);
  const isTabletOrMobile = useMediaQuery({ query: '(max-width: 1024px)' });

  return (
    <div>
      <TopBar
        isOpen={showMobileNav}
        setIsOpen={setShowMobileNav}
        isTabletOrMobile={isTabletOrMobile}
      />
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex-shrink-0">
              <Image
                src={'/speedymesh/speedymesh.png'}
                width={140}
                height={140}
                priority
                alt={t('LandingPage.logoAlt')}
                className="h-12 w-auto"
              />
            </div>

            <nav className="hidden lg:flex flex-1 justify-center">
              <div className="flex items-center space-x-8">
                {navItems.map((item, index) => (
                  <a
                    key={index}
                    href="#"
                    className={`text-sm font-medium transition-colors duration-200 ${
                      index === 0
                        ? 'text-[#00764B] '
                        : 'text-[#8F9BB7] hover:text-[#00764B]'
                    }`}
                  >
                    {item}
                  </a>
                ))}
              </div>
            </nav>

            <div className="flex items-center space-x-4">
              <button className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                <Image
                  src={'/speedymesh/notification.png'}
                  width={24}
                  height={24}
                  priority
                  alt={t('LandingPage.notificationsAlt')}
                />
              </button>
            </div>
          </div>
        </div>
      </header>{' '}
      <div className="bg-[#00764B1A] py-20 flex flex-col space-y-6 items-center">
        <div className="uppercase text-[#00764B] text-xs font-medium tracking-widest">
          {t('LandingPage.welcomeBanner')}
        </div>
        <div className="font-bold text-5xl max-w-xl text-center">
          {t('LandingPage.mainTitle')}
        </div>
        <div className="text-[#8F9BB7]">{t('LandingPage.subtitle')}</div>
      </div>
      <div>
        <div className="text-center text-4xl font-bold my-16">
          {t('LandingPage.workspaceTitle')}
        </div>
        <div className="space-y-12">
          {sections.map((section, index) => (
            <div
              key={index}
              className={`flex flex-row my-5 ${section.reverse ? 'flex-row-reverse' : ''}`}
            >
              <div className="flex-1 flex justify-center">
                <Image
                  src={section.imgSrc}
                  width={340}
                  height={340}
                  priority
                  alt=""
                />
              </div>
              <div className="flex-1 flex justify-center">
                <div className="space-y-3 max-w-[26rem]">
                  <div className="font-semibold text-3xl">{section.title}</div>
                  <div className="text-[#8F9BB7]">{section.description}</div>

                  <Link
                    prefetch
                    href={section.link}
                    className="bg-[#00764B] relative top-6 px-4 py-3 text-white text-sm rounded-md"
                  >
                    {t('LandingPage.workspaceButton')}
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="max-w-7xl mx-auto flex justify-between my-14">
        <div className="space-y-5">
          <div>
            <Image
              src={'/speedymesh/speedymesh.png'}
              width={300}
              height={300}
              priority
              alt=""
            />
          </div>
          <div className="text-[#8F9BB7] max-w-xs text-xs">
            {t('LandingPage.footerTagline')}
          </div>
          <div className="flex flex-row space-x-2">
            <div>
              <FaYoutube size={15} color="00764B" />
            </div>
            <div>
              <FaLinkedin size={15} color="00764B" />
            </div>
            <div>
              <FaInstagram size={15} color="00764B" />
            </div>
            <div>
              <FaFacebookF size={15} color="00764B" />
            </div>
            <div>
              <FaTwitter size={15} color="00764B" />
            </div>
          </div>
        </div>
        <div className="flex flex-row space-x-12">
          <div>
            <div className="my-4 font-semibold">
              {t('LandingPage.footerPlatform')}
            </div>
            <div className="text-[#8F9BB7]">
              {t('LandingPage.footerContribution')}
            </div>
            <div className="text-[#8F9BB7]">
              {t('LandingPage.footerMaintenance')}
            </div>
            <div className="text-[#8F9BB7]">
              {t('LandingPage.footerContact')}
            </div>
          </div>
          <div>
            <div className="my-4 font-semibold">
              {t('LandingPage.footerResources')}
            </div>
            <div className="text-[#8F9BB7]">{t('LandingPage.footerQA')}</div>
            <div className="text-[#8F9BB7]">
              {t('LandingPage.footerBestPractices')}
            </div>
            <div className="text-[#8F9BB7]">
              {t('LandingPage.footerReports')}
            </div>
          </div>
        </div>
      </div>
      <div className="text-center text-[#8F9BB7] my-4 text-sm">
        {t('LandingPage.copyright')} |{' '}
        <span className="underline text-[#00764B]">
          {t('LandingPage.terms')}
        </span>{' '}
        |{' '}
        <span className="underline text-[#00764B]">
          {t('LandingPage.privacy')}
        </span>
      </div>
    </div>
  );
}
