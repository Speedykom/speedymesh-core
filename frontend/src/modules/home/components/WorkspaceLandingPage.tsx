import { useRouter } from 'next/router';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import TopBar from '@/common/components/layout/TopBar';
import { inter } from '@/lib/typography';
import branding from '@/common/config/branding';
import type { WorkspaceCardConfig } from '@/common/config/branding';
import {
  BarChart3,
  GraduationCap,
  LineChart,
  Layers,
  Youtube,
  Linkedin,
  Instagram,
  Facebook,
  Twitter,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// Allowlist of icons a theme's home.workspaceCards[].icon may reference by
// name — keeps config.json declarative without letting it import arbitrary
// components. Add to this list as new workspace-style themes need icons.
const CARD_ICONS: Record<string, LucideIcon> = {
  BarChart3,
  GraduationCap,
  LineChart,
};

const SOCIAL_LINKS: { key: string; icon: LucideIcon }[] = [
  { key: 'youtube', icon: Youtube },
  { key: 'linkedin', icon: Linkedin },
  { key: 'instagram', icon: Instagram },
  { key: 'facebook', icon: Facebook },
  { key: 'twitter', icon: Twitter },
];

/**
 * A "choose your workspace" gateway page rendered at /home instead of the
 * role-based dashboard when the active theme's config.json sets
 * `home.layout: "workspace"`. Fully theme-agnostic: card icons/links come
 * from branding.home.workspaceCards, all copy from i18n (base strings in
 * en.json/fr.json, overridden per-theme via config.json's i18nOverrides —
 * see workspaceHome.* below).
 */
export default function WorkspaceLandingPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const cards: WorkspaceCardConfig[] = branding.home.workspaceCards;

  return (
    <div
      className={`min-h-screen bg-white pt-16 text-[#1f2937] antialiased ${inter.className}`}
    >
      <TopBar showSidebarToggle={false} />
      <div className="bg-[#eaf1ee] px-4 py-14 sm:px-6 lg:px-12 text-center">
        <p className="text-[12px] font-semibold tracking-wider text-primary uppercase">
          {t('workspaceHome.eyebrow')}
        </p>
        <h1 className="mt-3 text-[32px] sm:text-[40px] font-bold leading-tight text-[#111827]">
          {t('workspaceHome.title')}
        </h1>
        <p className="mt-2 text-[15px] text-gray-500">
          {t('workspaceHome.subtitle')}
        </p>
      </div>

      <div className="px-4 py-14 sm:px-6 lg:px-12">
        <h2 className="text-center text-[24px] font-bold text-[#111827] mb-10">
          {t('workspaceHome.chooseWorkspace')}
        </h2>

        <div className="max-w-4xl mx-auto divide-y divide-gray-200">
          {cards.map((card, index) => {
            const Icon = CARD_ICONS[card.icon] ?? Layers;
            const reversed = index % 2 === 1;
            const comingSoonId = `${card.key}-coming-soon`;
            return (
              <div
                key={card.key}
                className={`flex flex-col sm:flex-row items-center gap-8 py-10 ${
                  reversed ? 'sm:flex-row-reverse' : ''
                } ${card.href ? '' : 'opacity-50'}`}
              >
                <div className="flex-shrink-0 w-32 h-32 flex items-center justify-center">
                  <Icon
                    size={72}
                    strokeWidth={1.25}
                    className="text-[#111827]"
                  />
                </div>
                <div
                  className={`flex-1 min-w-0 text-center sm:text-left ${
                    reversed ? 'sm:text-right' : ''
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 justify-center sm:justify-start ${
                      reversed ? 'sm:justify-end' : ''
                    }`}
                  >
                    <h3 className="text-[20px] font-bold text-[#111827]">
                      {t(`workspaceHome.cards.${card.key}.title`)}
                    </h3>
                    {!card.href && (
                      <span
                        id={comingSoonId}
                        className="px-2 py-0.5 text-[11px] font-medium text-gray-500 bg-gray-200 rounded-full"
                      >
                        {t('workspaceHome.comingSoon')}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-[14px] leading-6 text-gray-500">
                    {t(`workspaceHome.cards.${card.key}.description`)}
                  </p>
                  {card.href ? (
                    <button
                      type="button"
                      onClick={() => router.push(card.href as string)}
                      className="mt-4 px-5 py-2.5 text-[13px] font-medium text-white bg-primary rounded-md hover:bg-primary-hover transition-colors"
                    >
                      {t('workspaceHome.goToWorkspace')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-disabled="true"
                      aria-describedby={comingSoonId}
                      onClick={(e) => e.preventDefault()}
                      className="mt-4 px-5 py-2.5 text-[13px] font-medium text-gray-400 bg-gray-100 rounded-md cursor-not-allowed"
                    >
                      {t('workspaceHome.goToWorkspace')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <footer className="bg-[#f3f4f6] px-4 pt-16 pb-8 sm:px-6 lg:px-12">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:justify-between gap-12">
          <div className="max-w-xs">
            <Image
              src={branding.logos.main}
              alt={branding.appName}
              width={112}
              height={112}
              className="h-28 w-28 object-contain"
            />
            <p className="mt-4 text-[13px] text-gray-500">
              {t('workspaceHome.footer.tagline')}
            </p>
            <div className="mt-4 flex items-center gap-3">
              {SOCIAL_LINKS.map(({ key, icon: Icon }) => (
                <a
                  key={key}
                  href="#"
                  aria-label={key}
                  className="text-primary hover:opacity-70 transition-opacity"
                >
                  <Icon size={18} />
                </a>
              ))}
            </div>
          </div>

          <div className="flex gap-16">
            <div>
              <h3 className="text-[14px] font-bold text-[#111827] mb-3">
                {t('workspaceHome.footer.platform')}
              </h3>
              <ul className="space-y-2 text-[13px] text-gray-400">
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.contribution')}
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.maintenance')}
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.contact')}
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[#111827] mb-3">
                {t('workspaceHome.footer.resources')}
              </h3>
              <ul className="space-y-2 text-[13px] text-gray-400">
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.qaForum')}
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.bestPractices')}
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-primary">
                    {t('workspaceHome.footer.reports')}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 text-center text-[12px] text-gray-400">
          {t('workspaceHome.footer.aboutUs')} |{' '}
          {t('workspaceHome.footer.privacyPolicy')} |{' '}
          {t('workspaceHome.footer.cookiePolicy')}
        </div>
      </footer>
    </div>
  );
}
