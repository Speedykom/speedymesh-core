import Image from 'next/image';
import Link from 'next/link';
import { branding } from '@/common/config/branding';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useScroll, useTransform, useInView } from 'framer-motion';
import { useAuth } from '@/common/hooks/use-auth';
import { sourceSans } from '@/lib/typography';
import meshWaveImg from '@/assets/mesh-wave.png';
import LoginForm from '@/modules/auth/views/login';
import Button from '@/common/components/ui/Button';
import LanguageSwitcher from '@/common/components/LanguageSwitcher';
import {
  ArrowRight,
  Network,
  LayoutGrid,
  Shield,
  Package,
  Zap,
  Landmark,
  WifiOff,
  GitBranch,
  Activity,
  Lock,
  Puzzle,
  Code2,
  Compass,
  Wrench,
  GraduationCap,
  HeartHandshake,
  Phone,
  Globe,
  Trophy,
  Medal,
} from 'lucide-react';

/* ── design tokens ───────────────────────────────────────────── */
const TEAL = 'rgb(var(--color-primary))';
const DARK = '#191c1d';
const MUTED = '#42484c';

/* ── animation presets ───────────────────────────────────────── */
const ease = [0.22, 1, 0.36, 1] as const;

const staggerContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};
const staggerItem = {
  hidden: { opacity: 0, y: 28 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
  },
};

/* ── shared primitives ───────────────────────────────────────── */
function FadeUp({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.65, ease, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children }: { children: string }) {
  return (
    <p
      className="text-[12px] font-semibold tracking-[1.2px] uppercase mb-4"
      style={{ color: TEAL }}
    >
      {children}
    </p>
  );
}

function TealBtn({
  onClick,
  children,
  size = 'md',
  testId,
}: {
  onClick?: () => void;
  children: React.ReactNode;
  size?: 'md' | 'lg';
  testId?: string;
}) {
  return (
    <Button
      size="lg"
      onClick={onClick}
      data-testid={testId}
      className={size === 'lg' ? 'px-8 py-3.5 text-[15px]' : undefined}
    >
      {children}
    </Button>
  );
}

function Wrap({
  children,
  bg = 'white',
  className = '',
  id,
}: {
  children: React.ReactNode;
  bg?: 'white' | 'gray';
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={`w-full py-20 ${bg === 'gray' ? 'bg-[#f5f6f7]' : 'bg-white'} ${className}`}
    >
      <div className="max-w-[1216px] mx-auto px-5 sm:px-10 lg:px-[64px]">
        {children}
      </div>
    </section>
  );
}

/* ── Scroll progress bar ─────────────────────────────────────── */
function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <motion.div
      className="absolute bottom-0 left-0 right-0 h-[2px] origin-left"
      style={{ scaleX, backgroundColor: TEAL }}
    />
  );
}

/* ── Count-up number ─────────────────────────────────────────── */
function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (!inView || !ref.current) return;
    const match = value.match(/^(\d+)(.*)$/);
    if (!match) {
      ref.current.textContent = value;
      return;
    }
    const target = parseInt(match[1]);
    const suffix = match[2];
    let current = 0;
    const steps = 45;
    const increment = target / steps;
    const timer = setInterval(() => {
      current = Math.min(current + increment, target);
      if (ref.current) ref.current.textContent = Math.round(current) + suffix;
      if (current >= target) clearInterval(timer);
    }, 900 / steps);
    return () => clearInterval(timer);
  }, [inView, value]);

  return (
    <p ref={ref} className="text-[30px] leading-[36px]" style={{ color: TEAL }}>
      {value}
    </p>
  );
}

/* ── Mesh network background ─────────────────────────────────── */
function MeshBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Canvas 2D takes resolved color strings only — CSS variables are not
    // resolved here — so read the brand channels off the document.
    const TEAL_RGB =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--color-primary')
        .trim()
        .replace(/\s+/g, ',') || '86,160,154';
    const COUNT = 55;
    const MAX_DIST = 160;
    const SPEED = 0.35;

    type Node = { x: number; y: number; vx: number; vy: number; r: number };
    let nodes: Node[] = [];
    let animId: number;

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      nodes = Array.from({ length: COUNT }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * SPEED,
        vy: (Math.random() - 0.5) * SPEED,
        r: 1.5 + Math.random() * 2,
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      }
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < MAX_DIST) {
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.strokeStyle = `rgba(${TEAL_RGB},${((1 - d / MAX_DIST) * 0.25).toFixed(2)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      for (const n of nodes) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${TEAL_RGB},0.45)`;
        ctx.fill();
      }
      animId = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);
    draw();
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ pointerEvents: 'none' }}
    />
  );
}

/* ── Nav ─────────────────────────────────────────────────────── */
function scrollTo(id: string) {
  document
    .querySelector(id)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Nav({ onGetStarted }: { onGetStarted: () => void }) {
  const { t } = useTranslation();
  const navLinks = [
    { label: t('landing.nav.why'), href: '#why-mesh' },
    { label: t('landing.nav.principles'), href: '#principles' },
    { label: t('landing.nav.sectors'), href: '#sectors' },
    { label: t('landing.nav.trackRecord'), href: '#track-record' },
    { label: t('landing.nav.architecture'), href: '#architecture' },
  ];
  return (
    <nav className="site-nav sticky top-0 z-50 bg-white border-b border-gray-100 relative overflow-x-clip">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <ScrollProgress />
      </div>
      <div className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-[64px] h-[76px] flex items-center justify-between gap-3 sm:gap-8">
        <Image
          src={branding.logos.main}
          width={156}
          height={28}
          alt={branding.appName}
          style={{ objectFit: 'contain' }}
          className="h-10 w-auto max-w-[110px] sm:max-w-[200px] flex-shrink-0 cursor-pointer object-contain"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        />
        <div className="hidden xl:flex items-center gap-1 flex-1 justify-center">
          {navLinks.map((link) => (
            <Button
              key={link.href}
              variant="ghost"
              onClick={() => scrollTo(link.href)}
              aria-label={t('landing.nav.navigateTo', { label: link.label })}
            >
              {link.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <LanguageSwitcher />
          <TealBtn onClick={onGetStarted} testId="auth-login-trigger">
            {t('landing.getStarted')}
          </TealBtn>
        </div>
      </div>
    </nav>
  );
}

/* ── Hero ────────────────────────────────────────────────────── */
function Hero({ onGetStarted }: { onGetStarted: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="relative bg-white pt-[120px] pb-[100px] overflow-hidden">
      <MeshBackground />
      <div className="relative z-10 max-w-[1216px] mx-auto px-5 sm:px-10 lg:px-[64px] text-center">
        {/* Governance Anchor badge */}
        <motion.div
          className="flex justify-center mb-8"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease }}
        >
          <div
            className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-[12px] px-4 sm:px-8 py-3"
            style={{ backgroundColor: '#f2f4f5' }}
          >
            <span
              className="text-[10px] font-bold tracking-[3px] uppercase whitespace-nowrap"
              style={{ color: TEAL }}
            >
              {t('landing.hero.governanceAnchor')}
            </span>
            <div
              className="hidden sm:block w-px h-4 flex-shrink-0"
              style={{ backgroundColor: 'rgba(188,201,200,0.3)' }}
            />
            <div className="flex items-center gap-2 text-[12px] tracking-[0.3px] whitespace-nowrap">
              <span style={{ color: DARK }}>{t('landing.hero.ownedBy')}</span>
              <span className="font-bold" style={{ color: TEAL }}>
                Speedykom
              </span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="11" className="fill-primary" />
                <path
                  d="M7 12l3.5 3.5L17 9"
                  stroke="white"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
        </motion.div>

        <motion.h1
          className="text-[38px] leading-[46px] sm:text-[52px] sm:leading-[62px] lg:text-[64px] lg:leading-[74px] tracking-[-1.6px] mb-8 mx-auto"
          style={{ color: DARK }}
          initial={{ opacity: 0, y: 48 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease, delay: 0.1 }}
        >
          {t('landing.hero.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.hero.titleHighlightOne')}
          </span>
          <br />
          <span style={{ color: TEAL }}>
            {t('landing.hero.titleHighlightTwo')}
          </span>
          {t('landing.hero.titleEnd')}
        </motion.h1>
        <motion.p
          className="text-[18px] leading-[30px] max-w-[620px] mx-auto mb-10"
          style={{ color: MUTED }}
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease, delay: 0.18 }}
        >
          {t('landing.hero.body')}
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease, delay: 0.34 }}
        >
          <TealBtn onClick={onGetStarted} size="lg" testId="auth-login-trigger">
            {t('landing.getStarted')} <ArrowRight size={16} />
          </TealBtn>
        </motion.div>
      </div>
    </section>
  );
}

/* ── Metrics Bar ─────────────────────────────────────────────── */
function MetricsBar() {
  const { t } = useTranslation();
  const stats = [
    { label: t('landing.metrics.africanCountries'), value: '28+' },
    { label: t('landing.metrics.institutionalPartners'), value: '55+' },
    { label: t('landing.metrics.projectsDelivered'), value: '50+' },
    { label: t('landing.metrics.dataSovereignty'), value: '100%' },
  ];
  return (
    <section className="bg-white px-5 sm:px-10 lg:px-[64px] pb-16">
      <FadeUp>
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: '-60px' }}
          className="max-w-[1216px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 p-6 sm:p-8 lg:p-10 rounded-[8px]"
          style={{ boxShadow: '0px 32px 32px rgba(0,0,0,0.05)' }}
        >
          {stats.map((s) => (
            <motion.div
              key={s.value}
              variants={staggerItem}
              className="flex flex-col gap-1"
            >
              <p
                className="text-[12px] tracking-[1.2px] uppercase"
                style={{ color: MUTED }}
              >
                {s.label}
              </p>
              <CountUp value={s.value} />
            </motion.div>
          ))}
        </motion.div>
      </FadeUp>
    </section>
  );
}

/* ── Why Mesh Enables Space ──────────────────────────────────── */
const MESH_HUB_PATH =
  'M56 124C52.6667 124 49.8333 122.833 47.5 120.5C45.1667 118.167 44 115.333 44 112C44 108.667 45.1667 105.833 47.5 103.5C49.8333 101.167 52.6667 100 56 100C56.9333 100 57.8 100.1 58.6 100.3C59.4 100.5 60.1667 100.767 60.9 101.1L66.6 94C64.7333 91.9333 63.4333 89.6 62.7 87C61.9667 84.4 61.8 81.8 62.2 79.2L54.1 76.5C52.9667 78.1667 51.5333 79.5 49.8 80.5C48.0667 81.5 46.1333 82 44 82C40.6667 82 37.8333 80.8333 35.5 78.5C33.1667 76.1667 32 73.3333 32 70C32 66.6667 33.1667 63.8333 35.5 61.5C37.8333 59.1667 40.6667 58 44 58C47.3333 58 50.1667 59.1667 52.5 61.5C54.8333 63.8333 56 66.6667 56 70C56 70.1333 56 70.2667 56 70.4C56 70.5333 56 70.6667 56 70.8L64.1 73.6C65.4333 71.2 67.2167 69.1667 69.45 67.5C71.6833 65.8333 74.2 64.7667 77 64.3V55.6C74.4 54.8667 72.25 53.45 70.55 51.35C68.85 49.25 68 46.8 68 44C68 40.6667 69.1667 37.8333 71.5 35.5C73.8333 33.1667 76.6667 32 80 32C83.3333 32 86.1667 33.1667 88.5 35.5C90.8333 37.8333 92 40.6667 92 44C92 46.8 91.1333 49.25 89.4 51.35C87.6667 53.45 85.5333 54.8667 83 55.6V64.3C85.8 64.7667 88.3167 65.8333 90.55 67.5C92.7833 69.1667 94.5667 71.2 95.9 73.6L104 70.8C104 70.6667 104 70.5333 104 70.4C104 70.2667 104 70.1333 104 70C104 66.6667 105.167 63.8333 107.5 61.5C109.833 59.1667 112.667 58 116 58C119.333 58 122.167 59.1667 124.5 61.5C126.833 63.8333 128 66.6667 128 70C128 73.3333 126.833 76.1667 124.5 78.5C122.167 80.8333 119.333 82 116 82C113.867 82 111.917 81.5 110.15 80.5C108.383 79.5 106.967 78.1667 105.9 76.5L97.8 79.2C98.2 81.8 98.0333 84.3833 97.3 86.95C96.5667 89.5167 95.2667 91.8667 93.4 94L99.1 101C99.8333 100.667 100.6 100.417 101.4 100.25C102.2 100.083 103.067 100 104 100C107.333 100 110.167 101.167 112.5 103.5C114.833 105.833 116 108.667 116 112C116 115.333 114.833 118.167 112.5 120.5C110.167 122.833 107.333 124 104 124C100.667 124 97.8333 122.833 95.5 120.5C93.1667 118.167 92 115.333 92 112C92 110.667 92.2167 109.383 92.65 108.15C93.0833 106.917 93.6667 105.8 94.4 104.8L88.7 97.7C85.9667 99.2333 83.05 100 79.95 100C76.85 100 73.9333 99.2333 71.2 97.7L65.6 104.8C66.3333 105.8 66.9167 106.917 67.35 108.15C67.7833 109.383 68 110.667 68 112C68 115.333 66.8333 118.167 64.5 120.5C62.1667 122.833 59.3333 124 56 124Z';

function WhyMesh() {
  const { t } = useTranslation();
  return (
    <Wrap bg="gray" id="why-mesh">
      <FadeUp className="text-center">
        <Eyebrow>{t('landing.why.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-6"
          style={{ color: DARK }}
        >
          {t('landing.why.titleStart')}
          <span style={{ color: TEAL }}>{t('landing.why.titleHighlight')}</span>
          {t('landing.why.titleMiddle')}
          <span style={{ color: TEAL }}>{t('landing.why.titleEnd')}</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[600px] mx-auto mb-14 text-center"
          style={{ color: '#3d4949' }}
        >
          {t('landing.why.body')}
        </p>
      </FadeUp>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_140px_1fr] items-center mb-8 gap-4">
        {/* ─ Your Mesh card ─ */}
        <motion.div
          className="relative overflow-hidden rounded-[8px] p-[41px] h-full"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(188,201,200,0.2)',
          }}
          initial={{ opacity: 0, x: -48 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.65, ease }}
        >
          {/* Hub-and-spoke decorative */}
          <div className="absolute top-0 right-0 pointer-events-none select-none">
            <svg
              width="160"
              height="156"
              viewBox="0 0 160 156"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <g opacity="0.1">
                <path d={MESH_HUB_PATH} fill="#191C1D" />
              </g>
            </svg>
          </div>

          <div
            className="w-[56px] h-[56px] rounded-[16px] flex items-center justify-center mb-5"
            style={{ backgroundColor: `${TEAL}1a` }}
          >
            <Network size={24} style={{ color: TEAL }} />
          </div>
          <h3
            className="text-[24px] font-bold mb-3 leading-tight"
            style={{ color: DARK }}
          >
            {t('landing.why.yourMesh.title')}
          </h3>
          <p
            className="text-[14px] leading-[22.75px]"
            style={{ color: '#3d4949' }}
          >
            {t('landing.why.yourMesh.body')}
          </p>
        </motion.div>

        {/* ─ Connector ─ */}
        <FadeUp delay={0.2} className="flex flex-col items-center gap-4 px-2">
          <svg
            viewBox="0 0 140 20"
            width="100%"
            height="20"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect x="0" y="9" width="126" height="2" className="fill-primary" />
            <path
              d="M127.775 20L126 18.225L134.225 10L126 1.775L127.775 0L137.775 10L127.775 20"
              className="fill-primary"
            />
          </svg>
          <div className="bg-white rounded-full px-4 py-2 shadow-sm flex items-center justify-center">
            <Image
              src={branding.logos.loader}
              alt={branding.appName}
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
          </div>
          <svg
            viewBox="0 0 140 20"
            width="100%"
            height="20"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M10 0L11.775 1.775L3.55 10L11.775 18.225L10 20L0 10L10 0"
              className="fill-primary"
            />
            <rect
              x="19.775"
              y="9"
              width="108"
              height="2"
              className="fill-primary"
            />
            <rect
              x="131.775"
              y="6"
              width="8"
              height="8"
              rx="4"
              className="fill-primary"
              fillOpacity="0.3"
            />
          </svg>
        </FadeUp>

        {/* ─ Data Space card ─ */}
        <motion.div
          className="relative overflow-hidden rounded-[8px] p-[41px] h-full"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(188,201,200,0.2)',
          }}
          initial={{ opacity: 0, x: 48 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.65, ease }}
        >
          {/* 2×2 grid decorative */}
          <div className="absolute top-0 right-0 pointer-events-none select-none">
            <svg
              width="136"
              height="136"
              viewBox="0 0 136 136"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <g opacity="0.1">
                <path
                  d="M32 64V32H64V64H32V64M32 104V72H64V104H32V104M72 64V32H104V64H72V64M72 104V72H104V104H72V104"
                  fill="#191C1D"
                />
              </g>
            </svg>
          </div>

          <div
            className="w-[56px] h-[56px] rounded-[16px] flex items-center justify-center mb-5"
            style={{ backgroundColor: `${TEAL}1a` }}
          >
            <LayoutGrid size={24} style={{ color: TEAL }} />
          </div>
          <h3
            className="text-[24px] font-bold mb-3 leading-tight"
            style={{ color: DARK }}
          >
            {t('landing.why.dataSpace.title')}
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-5"
            style={{ color: '#3d4949' }}
          >
            {t('landing.why.dataSpace.body')}
          </p>
          <div className="flex gap-2">
            {[
              t('landing.why.tags.multiTenant'),
              t('landing.why.tags.sovereign'),
            ].map((tag) => (
              <span
                key={tag}
                className="text-[10px] font-bold tracking-[0.5px] uppercase px-3 py-1 rounded-[2px]"
                style={{
                  backgroundColor: 'rgba(188,201,200,0.2)',
                  color: '#3d4949',
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        </motion.div>
      </div>

      {/* ─ Connective bento ─ */}
      <FadeUp delay={0.1}>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Left text panel */}
          <div
            className="col-[1/-1] md:col-[1/span_8] rounded-[8px] p-[48px]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            <h3
              className="text-[30px] font-bold leading-tight mb-4"
              style={{ color: DARK }}
            >
              {t('landing.why.bento.titleStart')}
              <span style={{ color: TEAL }}>
                {t('landing.why.bento.highlight')}
              </span>
              {t('landing.why.bento.titleEnd')}
            </h3>
            <p
              className="text-[18px] leading-[29.25px]"
              style={{ color: '#3d4949' }}
            >
              {t('landing.why.bento.body')}
            </p>
          </div>

          {/* Right image panel */}
          <div className="col-[1/-1] md:col-[9/span_4] relative rounded-[8px] overflow-hidden min-h-[280px]">
            <Image
              src={meshWaveImg}
              alt={t('landing.why.imageAlt')}
              fill
              unoptimized
              className="object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(to top, rgba(0,103,103,0.6) 0%, transparent 100%)',
              }}
            />
          </div>
        </div>
      </FadeUp>
    </Wrap>
  );
}

/* ── Principles ──────────────────────────────────────────────── */
function Principles() {
  const { t } = useTranslation();
  const items = [
    {
      num: t('landing.principles.domainOwnership.num'),
      icon: Shield,
      title: t('landing.principles.domainOwnership.title'),
      body: t('landing.principles.domainOwnership.body'),
    },
    {
      num: t('landing.principles.dataAsProduct.num'),
      icon: Package,
      title: t('landing.principles.dataAsProduct.title'),
      body: t('landing.principles.dataAsProduct.body'),
    },
    {
      num: t('landing.principles.selfServe.num'),
      icon: Zap,
      title: t('landing.principles.selfServe.title'),
      body: t('landing.principles.selfServe.body'),
    },
    {
      num: t('landing.principles.federatedGovernance.num'),
      icon: Landmark,
      title: t('landing.principles.federatedGovernance.title'),
      body: t('landing.principles.federatedGovernance.body'),
    },
  ];

  return (
    <Wrap id="principles">
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.principles.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.principles.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.principles.titleHighlight')}
          </span>
        </h2>
        <p className="text-[16px] leading-[26px]" style={{ color: '#3d4949' }}>
          {t('landing.principles.subtitle')}
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {items.map((item, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="relative rounded-[8px] p-[41px]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            {/* number — top right */}
            <p
              className="absolute top-[20px] right-[24px] text-[10px] font-bold tracking-[2px] uppercase"
              style={{ color: 'rgba(188,201,200,0.9)' }}
            >
              {item.num}
            </p>

            {/* icon */}
            <div
              className="w-[56px] h-[56px] rounded-[16px] flex items-center justify-center mb-6"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <item.icon size={22} style={{ color: TEAL }} />
            </div>

            <h3
              className="text-[22px] font-bold mb-3 leading-tight"
              style={{ color: DARK }}
            >
              {item.title}
            </h3>
            <p
              className="text-[14px] leading-[22.75px]"
              style={{ color: '#3d4949' }}
            >
              {item.body}
            </p>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Future-Proof Infrastructure ────────────────────────────── */
function FutureProof() {
  const { t } = useTranslation();
  const cards = [
    {
      Icon: Shield,
      title: t('landing.futureProof.decentralised.title'),
      body: t('landing.futureProof.decentralised.body'),
    },
    {
      Icon: Network,
      title: t('landing.futureProof.interoperability.title'),
      body: t('landing.futureProof.interoperability.body'),
    },
    {
      Icon: WifiOff,
      title: t('landing.futureProof.lowResource.title'),
      body: t('landing.futureProof.lowResource.body'),
    },
    {
      Icon: Activity,
      title: t('landing.futureProof.federatedAnalytics.title'),
      body: t('landing.futureProof.federatedAnalytics.body'),
    },
  ];
  return (
    <Wrap>
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.futureProof.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.futureProof.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.futureProof.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[600px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          {t('landing.futureProof.body')}
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {cards.map((card, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="rounded-[8px] p-[32px] flex flex-col"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            <div
              className="w-[48px] h-[48px] rounded-[14px] flex items-center justify-center mb-auto"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <card.Icon size={20} style={{ color: TEAL }} aria-hidden="true" />
            </div>
            <div className="mt-10">
              <h3
                className="text-[18px] font-bold mb-3 leading-tight"
                style={{ color: DARK }}
              >
                {card.title}
              </h3>
              <p
                className="text-[13px] leading-[21px]"
                style={{ color: '#3d4949' }}
              >
                {card.body}
              </p>
            </div>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Sectors ─────────────────────────────────────────────────── */
function Sectors() {
  const { t } = useTranslation();
  const sectors = [
    {
      icon: Shield,
      title: t('landing.sectors.health.title'),
      body: t('landing.sectors.health.body'),
      tag: t('landing.sectors.health.tag'),
    },
    {
      icon: Package,
      title: t('landing.sectors.minerals.title'),
      body: t('landing.sectors.minerals.body'),
      tag: t('landing.sectors.minerals.tag'),
    },
    {
      icon: Activity,
      title: t('landing.sectors.energy.title'),
      body: t('landing.sectors.energy.body'),
      tag: t('landing.sectors.energy.tag'),
    },
    {
      icon: Zap,
      title: t('landing.sectors.agriculture.title'),
      body: t('landing.sectors.agriculture.body'),
      tag: t('landing.sectors.agriculture.tag'),
    },
    {
      icon: Landmark,
      title: t('landing.sectors.publicGovernance.title'),
      body: t('landing.sectors.publicGovernance.body'),
      tag: t('landing.sectors.publicGovernance.tag'),
    },
    {
      icon: GitBranch,
      title: t('landing.sectors.industry.title'),
      body: t('landing.sectors.industry.body'),
      tag: t('landing.sectors.industry.tag'),
    },
  ];

  return (
    <Wrap bg="gray" id="sectors">
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.sectors.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.sectors.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.sectors.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[540px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          {t('landing.sectors.body')}
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4"
      >
        {sectors.map((s, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="flex flex-col rounded-[8px] p-[32px]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            <div
              className="w-[48px] h-[48px] rounded-[14px] flex items-center justify-center mb-5"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <s.icon size={20} style={{ color: TEAL }} />
            </div>
            <h3
              className="text-[18px] font-bold mb-2 leading-tight"
              style={{ color: DARK }}
            >
              {s.title}
            </h3>
            <p
              className="text-[13px] leading-[21px] mb-5 flex-1"
              style={{ color: '#3d4949' }}
            >
              {s.body}
            </p>
            <p
              className="text-[10px] font-bold tracking-[1.5px] uppercase"
              style={{ color: TEAL }}
            >
              {'+ '}
              {s.tag}
            </p>
          </motion.div>
        ))}
      </motion.div>

      {/* Callout */}
      <FadeUp delay={0.1}>
        <div
          className="rounded-[8px] px-[48px] py-[36px] flex items-center justify-between gap-8"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(188,201,200,0.2)',
          }}
        >
          <div className="max-w-[540px]">
            <h3
              className="text-[22px] font-bold mb-2 leading-tight"
              style={{ color: DARK }}
            >
              {t('landing.sectors.callout.title')}
            </h3>
            <p
              className="text-[14px] leading-[22.75px]"
              style={{ color: '#3d4949' }}
            >
              {t('landing.sectors.callout.body')}
            </p>
          </div>
          <TealBtn>{t('landing.viewTechnicalDocs')}</TealBtn>
        </div>
      </FadeUp>
    </Wrap>
  );
}

/* ── Globally Validated ──────────────────────────────────────── */
function GloballyValidated() {
  const { t } = useTranslation();
  return (
    <Wrap bg="gray">
      <FadeUp>
        <Eyebrow>{t('landing.validated.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.validated.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.validated.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[520px] mb-12"
          style={{ color: '#3d4949' }}
        >
          {t('landing.validated.body')}
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {/* ─ Left card ─ */}
        <motion.div
          variants={staggerItem}
          className="relative overflow-hidden rounded-[8px] p-[41px] flex flex-col"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(188,201,200,0.2)',
          }}
        >
          <div className="absolute top-0 right-0 pointer-events-none select-none opacity-[0.06]">
            <Landmark size={140} color="#191C1D" />
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div
              className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <Medal size={16} style={{ color: TEAL }} />
            </div>
            <span
              className="text-[10px] font-bold tracking-[2px] uppercase"
              style={{ color: '#3d4949' }}
            >
              {t('landing.validated.award1.label')}
            </span>
          </div>

          <h3
            className="text-[22px] font-bold mb-4 leading-snug"
            style={{ color: DARK }}
          >
            {t('landing.validated.award1.title')}
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-8 flex-1"
            style={{ color: '#3d4949' }}
          >
            {t('landing.validated.award1.body')}
          </p>

          <p className="text-[13px] font-medium" style={{ color: TEAL }}>
            {t('landing.validated.institutionalValidation')}
          </p>
        </motion.div>

        {/* ─ Right card ─ */}
        <motion.div
          variants={staggerItem}
          className="relative overflow-hidden rounded-[8px] p-[41px] flex flex-col"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(188,201,200,0.2)',
          }}
        >
          <div className="absolute top-0 right-0 pointer-events-none select-none opacity-[0.06]">
            <Landmark size={140} color="#191C1D" />
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div
              className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <Trophy size={16} style={{ color: TEAL }} />
            </div>
            <span
              className="text-[10px] font-bold tracking-[2px] uppercase"
              style={{ color: '#3d4949' }}
            >
              {t('landing.validated.award2.label')}
            </span>
          </div>

          <h3
            className="text-[22px] font-bold mb-4 leading-snug"
            style={{ color: DARK }}
          >
            {t('landing.validated.award2.title')}
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-8 flex-1"
            style={{ color: '#3d4949' }}
          >
            {t('landing.validated.award2.body')}
          </p>

          <div className="flex items-end justify-between">
            <div>
              <p
                className="text-[10px] font-bold tracking-[1.5px] uppercase mb-1"
                style={{ color: DARK }}
              >
                {t('landing.validated.technicalScope')}
              </p>
              <p className="text-[13px]" style={{ color: '#3d4949' }}>
                {t('landing.validated.continentalSurveillance')}
              </p>
            </div>
            <div
              className="w-[32px] h-[32px] rounded-full flex items-center justify-center flex-shrink-0"
              style={{ border: '1px solid rgba(188,201,200,0.5)' }}
            >
              <Globe size={14} style={{ color: TEAL }} />
            </div>
          </div>
        </motion.div>
      </motion.div>
    </Wrap>
  );
}

/* ── Trusted & Adopted By ────────────────────────────────────── */
function TrustedBy() {
  const { t } = useTranslation();
  const orgs = [
    t('landing.trustedBy.orgs.africanUnion'),
    t('landing.trustedBy.orgs.cameroon'),
  ];
  return (
    <Wrap bg="gray">
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.trustedBy.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.trustedBy.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.trustedBy.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[540px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          {t('landing.trustedBy.body')}
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-2 md:grid-cols-4 gap-8"
      >
        {orgs.map((org, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="flex flex-col items-center gap-4"
          >
            <div
              className="w-[96px] h-[96px] rounded-full border-2 flex items-center justify-center"
              style={{ borderColor: `${TEAL}40` }}
            >
              <Landmark size={32} style={{ color: TEAL }} />
            </div>
            <span
              className="text-[11px] font-semibold tracking-[0.16em] uppercase text-center"
              style={{ color: MUTED }}
            >
              {org}
            </span>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Proven Track Record ─────────────────────────────────────── */
function TrackRecord() {
  const { t } = useTranslation();
  const cases = [
    {
      tags: [
        t('landing.trackRecord.tags.pandemic'),
        t('landing.trackRecord.tags.surveillance'),
      ],
      title: 'RePAN',
      body: t('landing.trackRecord.repan.body'),
    },
    {
      tags: [
        t('landing.trackRecord.tags.oneHealth'),
        t('landing.trackRecord.tags.auWide'),
      ],
      title: 'AU-DOHP',
      body: t('landing.trackRecord.oneHealthPlatform.body'),
    },
    {
      tags: [
        t('landing.trackRecord.tags.research'),
        t('landing.trackRecord.tags.interoperable'),
      ],
      title: 'COHIS',
      body: t('landing.trackRecord.collaborativeHealth.body'),
    },
    {
      tags: [
        t('landing.trackRecord.tags.regional'),
        t('landing.trackRecord.tags.security'),
      ],
      title: 'ICGLR DB',
      body: t('landing.trackRecord.icglrDb.body'),
    },
  ];

  return (
    <Wrap id="track-record">
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.trackRecord.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.trackRecord.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.trackRecord.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[520px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          {t('landing.trackRecord.body')}
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {cases.map((c, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="rounded-[8px] overflow-hidden"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            {/* Image placeholder */}
            <div
              className="h-[200px] flex items-center justify-center"
              style={{
                background:
                  'linear-gradient(160deg, rgba(188,201,200,0.35) 0%, rgba(188,201,200,0.1) 100%)',
              }}
            >
              <svg
                width="60"
                height="52"
                viewBox="0 0 60 52"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="1"
                  y="1"
                  width="58"
                  height="50"
                  rx="4"
                  stroke="rgba(188,201,200,0.7)"
                  strokeWidth="1.5"
                />
                <circle
                  cx="19"
                  cy="17"
                  r="5"
                  stroke="rgba(188,201,200,0.7)"
                  strokeWidth="1.5"
                />
                <path
                  d="M1 36L16 22L26 32L36 24L59 40"
                  stroke="rgba(188,201,200,0.7)"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Content */}
            <div className="p-[32px]">
              <div className="flex gap-2 mb-4">
                {c.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[10px] font-bold tracking-[1px] uppercase px-3 py-1 rounded-full"
                    style={{
                      border: '1px solid rgba(188,201,200,0.5)',
                      color: '#3d4949',
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <h3
                className="text-[20px] font-bold mb-2 leading-tight"
                style={{ color: DARK }}
              >
                {c.title}
              </h3>
              <p
                className="text-[13px] leading-[21px] mb-6"
                style={{ color: '#3d4949' }}
              >
                {c.body}
              </p>
              <Button
                variant="link"
                size="xs"
                icon={ArrowRight}
                iconPlacement="end"
                aria-label={t('landing.trackRecord.caseStudyAria', {
                  title: c.title,
                })}
                className="font-bold tracking-[1.5px] uppercase"
              >
                {t('landing.trackRecord.readCaseStudy')}
              </Button>
            </div>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Real Infrastructure ─────────────────────────────────────── */
function RealInfra() {
  const { t } = useTranslation();
  const caps = [
    {
      Icon: WifiOff,
      title: t('landing.realInfra.offlineFirst.title'),
      body: t('landing.realInfra.offlineFirst.body'),
    },
    {
      Icon: GitBranch,
      title: t('landing.realInfra.multiPoint.title'),
      body: t('landing.realInfra.multiPoint.body'),
    },
    {
      Icon: Activity,
      title: t('landing.realInfra.smartStreaming.title'),
      body: t('landing.realInfra.smartStreaming.body'),
    },
    {
      Icon: Lock,
      title: t('landing.realInfra.fullySovereign.title'),
      body: t('landing.realInfra.fullySovereign.body'),
    },
    {
      Icon: Puzzle,
      title: t('landing.realInfra.plugAndPlay.title'),
      body: t('landing.realInfra.plugAndPlay.body'),
    },
    {
      Icon: Code2,
      title: t('landing.realInfra.openByDesign.title'),
      body: t('landing.realInfra.openByDesign.body'),
    },
  ];
  return (
    <Wrap bg="gray">
      <FadeUp className="text-center mb-14">
        <Eyebrow>{t('landing.realInfra.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.realInfra.titleStart')}
          <span style={{ color: TEAL }}>
            {t('landing.realInfra.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[560px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          {t('landing.realInfra.body')}
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {caps.map((cap, index) => (
          <motion.div
            key={index}
            variants={staggerItem}
            className="rounded-[8px] p-[32px]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.6)',
              border: '1px solid rgba(188,201,200,0.2)',
            }}
          >
            <div
              className="w-[48px] h-[48px] rounded-[14px] flex items-center justify-center mb-5"
              style={{ backgroundColor: `${TEAL}1a` }}
            >
              <cap.Icon size={20} style={{ color: TEAL }} />
            </div>
            <h3
              className="text-[18px] font-bold mb-3 leading-tight"
              style={{ color: DARK }}
            >
              {cap.title}
            </h3>
            <p
              className="text-[13px] leading-[21px]"
              style={{ color: '#3d4949' }}
            >
              {cap.body}
            </p>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Architecture to Sustainability ──────────────────────────── */
function PhaseCard({
  num,
  Icon,
  title,
  body,
  teal = false,
  white = false,
}: {
  num: string;
  Icon: React.ElementType;
  title: string;
  body: string;
  teal?: boolean;
  white?: boolean;
}) {
  const bg = teal
    ? TEAL
    : white
      ? 'rgba(255,255,255,0.6)'
      : 'rgba(255,255,255,0.6)';
  const border = teal ? 'none' : '1px solid rgba(188,201,200,0.2)';
  const numColor = teal ? 'rgba(255,255,255,0.35)' : 'rgba(188,201,200,0.6)';
  const titleColor = teal ? 'white' : DARK;
  const bodyColor = teal ? 'rgba(255,255,255,0.75)' : '#3d4949';

  return (
    <div
      className="rounded-[8px] p-[32px] flex flex-col justify-between min-h-[220px]"
      style={{ backgroundColor: bg, border }}
    >
      <div className="flex items-start justify-between">
        <span
          className="text-[32px] font-light leading-none"
          style={{ color: numColor }}
        >
          {num}
        </span>
        {teal ? (
          <Icon size={18} style={{ color: 'rgba(255,255,255,0.8)' }} />
        ) : (
          <div
            className="w-[32px] h-[32px] rounded-[8px] flex items-center justify-center"
            style={{ backgroundColor: `${TEAL}1a` }}
          >
            <Icon size={15} style={{ color: TEAL }} />
          </div>
        )}
      </div>
      <div>
        <h3
          className="text-[20px] font-bold mb-2 leading-tight"
          style={{ color: titleColor }}
        >
          {title}
        </h3>
        <p className="text-[13px] leading-[21px]" style={{ color: bodyColor }}>
          {body}
        </p>
      </div>
    </div>
  );
}

function Architecture() {
  const { t } = useTranslation();
  return (
    <Wrap id="architecture">
      <FadeUp className="mb-12">
        <Eyebrow>{t('landing.architecture.eyebrow')}</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[62px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {t('landing.architecture.titleStart')}
          <br />
          <span style={{ color: TEAL }}>
            {t('landing.architecture.titleHighlight')}
          </span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[480px]"
          style={{ color: '#3d4949' }}
        >
          {t('landing.architecture.body')}
        </p>
      </FadeUp>

      <div>
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: '-80px' }}
          className="grid grid-cols-1 md:grid-cols-9 gap-4"
        >
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[1/span_5]"
          >
            <PhaseCard
              num="01"
              Icon={Compass}
              title={t('landing.architecture.design.title')}
              body={t('landing.architecture.design.body')}
            />
          </motion.div>
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[6/span_4]"
          >
            <PhaseCard
              num="02"
              Icon={Wrench}
              title={t('landing.architecture.build.title')}
              body={t('landing.architecture.build.body')}
              teal
            />
          </motion.div>
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[1/span_4]"
          >
            <PhaseCard
              num="03"
              Icon={GraduationCap}
              title={t('landing.architecture.transfer.title')}
              body={t('landing.architecture.transfer.body')}
            />
          </motion.div>
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[5/span_5]"
          >
            <PhaseCard
              num="04"
              Icon={HeartHandshake}
              title={t('landing.architecture.sustain.title')}
              body={t('landing.architecture.sustain.body')}
              white
            />
          </motion.div>
        </motion.div>
      </div>
    </Wrap>
  );
}

/* ── CTA ─────────────────────────────────────────────────────── */
function CTA({ onGetStarted }: { onGetStarted: () => void }) {
  const { t } = useTranslation();
  return (
    <Wrap bg="gray">
      <div className="text-center max-w-[800px] mx-auto">
        <FadeUp>
          <Eyebrow>{t('landing.cta.eyebrow')}</Eyebrow>
          <h2
            className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[62px] tracking-[-1.5px] mb-6"
            style={{ color: DARK }}
          >
            {t('landing.cta.titleStart')}
            <span style={{ color: TEAL }}>
              {t('landing.cta.titleHighlight')}
            </span>
          </h2>
        </FadeUp>
        <FadeUp delay={0.15}>
          <p
            className="text-[17px] leading-[28px] mb-10"
            style={{ color: '#3d4949' }}
          >
            {t('landing.cta.body')}
          </p>
          <TealBtn onClick={onGetStarted} size="lg">
            {t('landing.requestDemo')} <ArrowRight size={16} />
          </TealBtn>
        </FadeUp>
      </div>
    </Wrap>
  );
}

/* ── Footer ──────────────────────────────────────────────────── */
function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="site-footer bg-[#f5f6f7] border-t border-gray-200">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-[64px] py-14 grid grid-cols-2 md:grid-cols-4 gap-10">
        <div>
          <Image
            src={branding.logos.main}
            width={130}
            height={23}
            alt={branding.appName}
            className="h-8 w-auto max-w-[170px] object-contain mb-4"
            style={{ objectFit: 'contain' }}
          />
          <p
            className="text-[13px] leading-[22px] max-w-[200px]"
            style={{ color: '#3d4949' }}
          >
            {t('landing.footer.tagline')}
          </p>
        </div>
        <div>
          <p
            className="text-[12px] font-bold tracking-[0.14em] uppercase mb-4"
            style={{ color: DARK }}
          >
            {t('landing.footer.germanyHq')}
          </p>
          <p
            className="text-[13px] leading-[22px]"
            style={{ color: '#3d4949' }}
          >
            Henkestr. 91,
            <br />
            91052 Erlangen, Germany
          </p>
        </div>
        <div>
          <p
            className="text-[12px] font-bold tracking-[0.14em] uppercase mb-4"
            style={{ color: DARK }}
          >
            {t('landing.footer.tunisiaOffice')}
          </p>
          <p
            className="text-[13px] leading-[22px]"
            style={{ color: '#3d4949' }}
          >
            Bureau B4-2, El Menzah,
            <br />
            Tunis, Tunisia
          </p>
        </div>
        <div>
          <p
            className="text-[12px] font-bold tracking-[0.14em] uppercase mb-4"
            style={{ color: DARK }}
          >
            {t('landing.footer.connect')}
          </p>
          <div className="flex flex-col gap-2">
            <a
              href="tel:+4991311230366"
              className="text-[13px] flex items-center gap-2 transition-colors"
              style={{ color: '#3d4949' }}
            >
              <Phone size={13} style={{ color: TEAL }} aria-hidden="true" />
              +49 9131 123 0366
            </a>
            <a
              href="https://speedykom.de"
              target="_blank"
              rel="noreferrer"
              className="text-[13px] flex items-center gap-2 transition-colors"
              style={{ color: '#3d4949' }}
            >
              <Globe size={13} style={{ color: TEAL }} aria-hidden="true" />
              speedykom.de
            </a>
          </div>
        </div>
      </div>
      <div className="border-t border-gray-200">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-[64px] py-5 flex items-center justify-between">
          <p className="text-[13px]" style={{ color: '#3d4949' }}>
            {t('landing.footer.bottomTagline')}
          </p>
          <div className="flex items-center gap-6">
            <a href="#" className="text-[13px]" style={{ color: '#3d4949' }}>
              {t('landing.footer.privacyPolicy')}
            </a>
            <a href="#" className="text-[13px]" style={{ color: '#3d4949' }}>
              {t('landing.footer.termsOfService')}
            </a>
            <p className="text-[13px]" style={{ color: '#3d4949' }}>
              {t('landing.footer.copyright')}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

/* ── Page ────────────────────────────────────────────────────── */
function LandingPage() {
  const { signInWithKeyCloak } = useAuth();

  return (
    // A section that slides in sits off to the side until it is on screen, and
    // that must not make the whole page scroll sideways. `clip`, unlike
    // `hidden`, does not turn the page into a scroll container, so the sticky
    // top bar keeps working.
    <div
      className={`${sourceSans.className} min-h-screen bg-white overflow-x-clip`}
    >
      <Nav onGetStarted={signInWithKeyCloak} />
      <Hero onGetStarted={signInWithKeyCloak} />
      <MetricsBar />
      <WhyMesh />
      <FutureProof />
      <Principles />
      <Sectors />
      <GloballyValidated />
      <TrustedBy />
      <TrackRecord />
      <RealInfra />
      <Architecture />
      <CTA onGetStarted={signInWithKeyCloak} />
      <Footer />
    </div>
  );
}

// Footer row for the 'welcome' landing layout — mirrors the Keycloak login
// theme's footer (keycloak/theme/<name>/login/login.ftl): a "Powered by
// SpeedyMesh" mark, the deployment's partner logo, and Terms/Privacy links.
function WelcomeFooter() {
  const { t } = useTranslation();

  return (
    <footer className="flex items-center justify-center flex-wrap gap-x-10 gap-y-3 px-6 py-6 text-[11px] text-gray-400">
      {branding.footer.poweredBySpeedyMesh && (
        <div className="flex items-center gap-1.5">
          <span>{t('footer.poweredBy')}</span>
          <Image
            src="/speedymesh/speedymesh-logo.svg"
            alt="SpeedyMesh"
            width={80}
            height={16}
            className="h-4 w-auto"
          />
        </div>
      )}
      {branding.footer.partnerLogo.enabled &&
        branding.footer.partnerLogo.src && (
          <Image
            src={branding.footer.partnerLogo.src}
            alt={branding.footer.partnerLogo.alt}
            width={170}
            height={40}
            className="w-[170px] h-auto opacity-90"
          />
        )}
      <div className="flex gap-3">
        <Link href="/footer/terms-of-service" className="hover:text-gray-600">
          {t('footer.termsOfService')}
        </Link>
        <Link href="/footer/privacy" className="hover:text-gray-600">
          {t('footer.privacy')}
        </Link>
      </div>
    </footer>
  );
}

// Root route (`/`). Branded welcome screen by default (branding.landing.layout
// === 'welcome') so any new theme gets a themed pre-login page for free —
// speedymesh opts into the marketing page above via its config.json.
export default function Index() {
  if (branding.landing.layout === 'welcome') {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <div className="flex-1 flex items-center justify-center">
          <LoginForm />
        </div>
        <WelcomeFooter />
      </div>
    );
  }

  return <LandingPage />;
}
