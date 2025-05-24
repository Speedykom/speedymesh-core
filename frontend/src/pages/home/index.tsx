import Image from 'next/image';
import {
  FaYoutube,
  FaLinkedin,
  FaInstagram,
  FaFacebookF,
  FaTwitter,
} from 'react-icons/fa';
import TopBar from '@/common/components/Dashboard/TopBar';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
// import getConfig from 'next/config';

export default function Home() {
  const { t } = useTranslation();
  const titleRef = useRef(null);
  const section1Ref = useRef(null);
  const section2Ref = useRef(null);
  const section3Ref = useRef(null);
  const footerRef = useRef(null);
  const titleInView = useInView(titleRef, { once: true, amount: 0.3 });
  const section1InView = useInView(section1Ref, { once: true, amount: 0.3 });
  const section2InView = useInView(section2Ref, { once: true, amount: 0.3 });
  const section3InView = useInView(section3Ref, { once: true, amount: 0.3 });
  const footerInView = useInView(footerRef, { once: true, amount: 0.3 });

  // const { publicRuntimeConfig } = getConfig();

  const fadeInVariant = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6 },
    },
  };

  const welcomeBannerVariant = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, delay: 0.2 },
    },
  };

  const mainTitleVariant = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, delay: 0.4 },
    },
  };

  const subtitleVariant = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, delay: 0.6 },
    },
  };

  const sections = [
    {
      // link: publicRuntimeConfig.NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME.startsWith(
      //   'http'
      // )
      //   ? publicRuntimeConfig.NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME
      //   : `https://${publicRuntimeConfig.NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME}`,
      link: '/data-products',
      title: t('LandingPage.decisionMakingTitle'),
      description: t('LandingPage.decisionMakingDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
      ref: section3Ref,
      inView: section3InView,
    },
    {
      link: '/pipelines',
      title: t('LandingPage.capacityBuildingTitle'),
      description: t('LandingPage.capacityBuildingDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: true,
      ref: section2Ref,
      inView: section2InView,
    },
    {
      link: '/data-products',
      title: t('LandingPage.dataIntegrationTitle'),
      description: t('LandingPage.dataIntegrationDescription'),
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
      ref: section1Ref,
      inView: section1InView,
    },
  ];

  const navItems = [
    t('LandingPage.navHome'),
    t('LandingPage.navSolutions'),
    t('LandingPage.navCommunity'),
    t('LandingPage.navResources'),
    t('LandingPage.navContact'),
  ];

  return (
    <div>
      <TopBar />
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
          </div>
        </div>
      </header>
      <div className="bg-[#00764B1A] py-20 px-4 sm:px-6 flex flex-col space-y-6 items-center">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={welcomeBannerVariant}
          className="uppercase text-[#00764B] text-xs font-medium tracking-widest"
        >
          {t('LandingPage.welcomeBanner')}{' '}
        </motion.div>
        <motion.div
          initial="hidden"
          animate="visible"
          variants={mainTitleVariant}
          className="font-bold text-3xl md:text-4xl lg:text-5xl max-w-xl text-center leading-tight md:leading-[60px] lg:leading-[70px]"
        >
          {t('LandingPage.mainTitle')}
        </motion.div>
        <motion.div
          initial="hidden"
          animate="visible"
          variants={subtitleVariant}
          className="text-[#8F9BB7] text-center"
        >
          {t('LandingPage.subtitle')}
        </motion.div>
      </div>
      <div className="px-4 sm:px-6">
        <motion.div
          ref={titleRef}
          initial="hidden"
          animate={titleInView ? 'visible' : 'hidden'}
          variants={fadeInVariant}
          className="text-center text-2xl md:text-3xl lg:text-4xl font-bold my-8 md:my-16"
        >
          {t('LandingPage.workspaceTitle')}
        </motion.div>

        <div className="space-y-12">
          {sections.map((section, index) => (
            <motion.div
              key={index}
              ref={section.ref}
              initial="hidden"
              animate={section.inView ? 'visible' : 'hidden'}
              variants={fadeInVariant}
              className="mb-12"
            >
              <div
                className={`flex flex-col my-5 ${
                  section.reverse ? 'md:flex-row-reverse' : 'md:flex-row'
                }`}
              >
                <div className="flex-1 flex justify-center mb-6 md:mb-0">
                  <Image
                    src={section.imgSrc}
                    width={340}
                    height={340}
                    priority
                    alt=""
                    className="max-w-[280px] md:max-w-[340px]"
                  />
                </div>
                <div className="flex-1 flex justify-center">
                  <div className="space-y-3 max-w-[26rem] text-center md:text-left">
                    <div className="font-semibold text-2xl md:text-3xl">
                      {section.title}
                    </div>
                    <div className="text-[#8F9BB7]">{section.description}</div>
                    {index === 1 ? (
                      <button
                        disabled
                        className="bg-[#00764B] opacity-50 cursor-not-allowed inline-block relative top-6 px-4 py-3 text-white text-sm rounded-md"
                      >
                        {t('LandingPage.workspaceButton')}
                      </button>
                    ) : (
                      <Link
                        prefetch
                        href={section.link}
                        className="bg-[#00764B] inline-block relative top-6 px-4 py-3 text-white text-sm rounded-md"
                      >
                        {t('LandingPage.workspaceButton')}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              {index < sections.length - 1 && (
                <div className="border border-b border-gray-200 w-5/6 md:w-4/6 mx-auto mt-16"></div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
      <motion.div
        ref={footerRef}
        initial="hidden"
        animate={footerInView ? 'visible' : 'hidden'}
        variants={fadeInVariant}
        className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:justify-between my-14 space-y-8 md:space-y-0"
      >
        <div className="space-y-5">
          <div>
            <Image
              src={'/speedymesh/speedymesh.png'}
              width={250}
              height={250}
              priority
              alt=""
              className="max-w-xs"
            />
          </div>
          <div className="text-[#8F9BB7] max-w-xs text-xs">
            {t('LandingPage.footerTagline')}
          </div>
          <div className="flex flex-row space-x-4 md:space-x-2">
          </div>
        </div>
        <div className="flex flex-col sm:flex-row space-y-8 sm:space-y-0 sm:space-x-12">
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
      </motion.div>
      <div className="text-center text-[#8F9BB7] my-4 text-xs sm:text-sm px-4">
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
