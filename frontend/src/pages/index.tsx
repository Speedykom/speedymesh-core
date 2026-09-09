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
    <button
      onClick={onClick}
      data-testid={testId}
      className={`inline-flex items-center gap-2 rounded-lg font-semibold transition-colors text-white ${
        size === 'lg'
          ? 'px-8 py-[14px] text-[15px]'
          : 'px-5 py-[10px] text-[14px]'
      }`}
      style={{ backgroundColor: TEAL }}
      onMouseEnter={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.backgroundColor =
          'rgb(var(--color-primary-hover))')
      }
      onMouseLeave={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.backgroundColor = TEAL)
      }
    >
      {children}
    </button>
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
const NAV_LINKS = [
  { label: 'Why SpeedyMesh', href: '#why-mesh' },
  { label: 'Principles', href: '#principles' },
  { label: 'Sectors', href: '#sectors' },
  { label: 'Track Record', href: '#track-record' },
  { label: 'Architecture', href: '#architecture' },
];

function scrollTo(id: string) {
  document
    .querySelector(id)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Nav({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <nav className="sticky top-0 z-50 bg-white border-b border-gray-100 relative overflow-hidden">
      <ScrollProgress />
      <div className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-[64px] h-[76px] flex items-center justify-between gap-8">
        <Image
          src={branding.logos.main}
          width={156}
          height={28}
          alt={branding.appName}
          style={{ objectFit: 'contain' }}
          className="h-10 w-auto max-w-[200px] flex-shrink-0 cursor-pointer object-contain"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        />
        <div className="hidden md:flex items-center gap-1 flex-1 justify-center">
          {NAV_LINKS.map((link) => (
            <button
              key={link.href}
              onClick={() => scrollTo(link.href)}
              aria-label={`Navigate to ${link.label} section`}
              className="px-4 py-2 text-[14px] font-medium rounded-lg transition-colors whitespace-nowrap"
              style={{ color: MUTED }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = TEAL;
                (e.currentTarget as HTMLButtonElement).style.backgroundColor =
                  'rgb(var(--color-primary) / 0.06)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = MUTED;
                (e.currentTarget as HTMLButtonElement).style.backgroundColor =
                  'transparent';
              }}
            >
              {link.label}
            </button>
          ))}
        </div>
        <TealBtn onClick={onGetStarted} testId="auth-login-trigger">
          Get Started
        </TealBtn>
      </div>
    </nav>
  );
}

/* ── Hero ────────────────────────────────────────────────────── */
function Hero({ onGetStarted }: { onGetStarted: () => void }) {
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
            className="inline-flex items-center gap-4 rounded-[12px] px-8 py-3"
            style={{ backgroundColor: '#f2f4f5' }}
          >
            <span
              className="text-[10px] font-bold tracking-[3px] uppercase whitespace-nowrap"
              style={{ color: TEAL }}
            >
              Governance Anchor
            </span>
            <div
              className="w-px h-4 flex-shrink-0"
              style={{ backgroundColor: 'rgba(188,201,200,0.3)' }}
            />
            <div className="flex items-center gap-2 text-[12px] tracking-[0.3px] whitespace-nowrap">
              <span style={{ color: DARK }}>Developed by</span>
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
          {'SpeedyMesh The Federated '}
          <span style={{ color: TEAL }}>Data Space</span>
          <br />
          <span style={{ color: TEAL }}>Framework</span>
          {' Built for Any Environment'}
        </motion.h1>
        <motion.p
          className="text-[18px] leading-[30px] max-w-[620px] mx-auto mb-10"
          style={{ color: MUTED }}
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease, delay: 0.18 }}
        >
          SpeedyMesh is the foundation for sovereign, inter-organisational Data
          Spaces. State-of-the-art federated infrastructure for low-resource
          environments proven in Africa, ready for Europe, the US, and beyond.
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease, delay: 0.34 }}
        >
          <TealBtn onClick={onGetStarted} size="lg" testId="auth-login-trigger">
            Get Started <ArrowRight size={16} />
          </TealBtn>
        </motion.div>
      </div>
    </section>
  );
}

/* ── Metrics Bar ─────────────────────────────────────────────── */
function MetricsBar() {
  const stats = [
    { label: 'African Countries', value: '28+' },
    { label: 'Institutional Partners', value: '55+' },
    { label: 'Projects Delivered', value: '50+' },
    { label: 'Data Sovereignty', value: '100%' },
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
              key={s.label}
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
  return (
    <Wrap bg="gray" id="why-mesh">
      <FadeUp className="text-center">
        <Eyebrow>Evolution of Architecture</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-6"
          style={{ color: DARK }}
        >
          {'WHY '}
          <span style={{ color: TEAL }}>MESH</span>
          {' ENABLES '}
          <span style={{ color: TEAL }}>SPACE</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[600px] mx-auto mb-14 text-center"
          style={{ color: '#3d4949' }}
        >
          A Data Mesh governs data within an organisation, aligning internal
          teams around domain ownership and distributed responsibility.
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
            Your Mesh
          </h3>
          <p
            className="text-[14px] leading-[22.75px]"
            style={{ color: '#3d4949' }}
          >
            Governs data within an organization, aligning internal teams around
            domain ownership and distributed responsibility.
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
              src={branding.logos.favicon}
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
            Data Space
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-5"
            style={{ color: '#3d4949' }}
          >
            Enables sovereign data exchange between organizations, with no
            single authority, ensuring absolute trust and data privacy.
          </p>
          <div className="flex gap-2">
            {['Multi-Tenant', 'Sovereign'].map((tag) => (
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
              {'SpeedyMesh is the '}
              <span style={{ color: TEAL }}>connective layer</span>
              {' that makes both possible.'}
            </h3>
            <p
              className="text-[18px] leading-[29.25px]"
              style={{ color: '#3d4949' }}
            >
              It brings mesh-level governance to each participant, then
              federates them into a shared, trustworthy Data Space. This unified
              approach eliminates friction between internal alignment and
              external collaboration.
            </p>
          </div>

          {/* Right image panel */}
          <div className="col-[1/-1] md:col-[9/span_4] relative rounded-[8px] overflow-hidden min-h-[280px]">
            <Image
              src={meshWaveImg}
              alt="SpeedyMesh network visualization"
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
  const items = [
    {
      num: '01 / INFRASTRUCTURE',
      icon: Shield,
      title: 'Domain Ownership',
      body: 'Ownership of a data asset given to the local team that is most familiar with it. Data should have one owner: the team that creates it.',
    },
    {
      num: '02 / ASSETS',
      icon: Package,
      title: 'Data as a Product',
      body: 'Data is treated as a true product, not a by-product. Shared data must be discoverable, addressable, trustworthy, and secure so other teams can make good use of it.',
    },
    {
      num: '03 / AUTONOMY',
      icon: Zap,
      title: 'Self Serve Framework',
      body: 'Make domains autonomous in their execution through rapid data provisioning. Make data product customers autonomous in finding and consuming data without waiting for a central IT team.',
    },
    {
      num: '04 / STANDARDS',
      icon: Landmark,
      title: 'Federated Governance',
      body: 'Establish global standards that apply to all data products across the mesh, ideally applied automatically by the platform. Balance between decentralisation and centralisation: global coherence, local control.',
    },
  ];

  return (
    <Wrap id="principles">
      <FadeUp className="text-center mb-14">
        <Eyebrow>Our Philosophy</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Built on '}
          <span style={{ color: TEAL }}>Principles, Not Just Features</span>
        </h2>
        <p className="text-[16px] leading-[26px]" style={{ color: '#3d4949' }}>
          Bring the data together without taking it away.
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {items.map((item) => (
          <motion.div
            key={item.title}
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
  const cards = [
    {
      Icon: Shield,
      title: 'Decentralised by Design',
      body: 'Complete node sovereignty ensures your data stays under your control. Native encryption and distributed ledger protocols guarantee privacy without compromise.',
    },
    {
      Icon: Network,
      title: 'Interoperability, Not Lock-in',
      body: 'Built on open standards to bridge disparate infrastructures. Connect legacy systems to future networks without the friction of proprietary silos.',
    },
    {
      Icon: WifiOff,
      title: 'Low-Resource Ready',
      body: 'Engineered for reliability in bandwidth-constrained environments. Asynchronous syncing keeps your network operational even when the world goes offline.',
    },
    {
      Icon: Activity,
      title: 'Federated Analytics',
      body: 'Gain aggregate insights across your entire network without moving raw data. Compute where the data lives for maximum speed and security.',
    },
  ];
  return (
    <Wrap>
      <FadeUp className="text-center mb-14">
        <Eyebrow>Future-Proof Infrastructure</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Evolving Beyond '}
          <span style={{ color: TEAL }}>Centralisation</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[600px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          Traditional centralised architectures create data silos, sovereignty
          risks, and infrastructure dependencies. SpeedyMesh is the alternative.
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {cards.map((card) => (
          <motion.div
            key={card.title}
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
  const sectors = [
    {
      icon: Shield,
      title: 'Health',
      body: 'Federated patient records, disease surveillance, and supply chain visibility across hospitals and ministries.',
      tag: 'Interoperability First',
    },
    {
      icon: Package,
      title: 'Minerals & Mining',
      body: 'Traceability and provenance data for mineral supply chains, supporting responsible sourcing standards.',
      tag: 'Immutable Provenance',
    },
    {
      icon: Activity,
      title: 'Energy',
      body: 'Grid monitoring, renewable integration, and cross-utility data sharing. Active deployment in Senegal energy sector.',
      tag: 'Real-Time Grid IQ',
    },
    {
      icon: Zap,
      title: 'Agriculture',
      body: 'Farm-to-market data, soil and weather analytics. Linux Foundation adoption ensures open sustainability.',
      tag: 'Agro-Data Fabric',
    },
    {
      icon: Landmark,
      title: 'Public Governance',
      body: 'Inter-ministerial data sharing, cross-border cooperation, and regional integration platforms.',
      tag: 'Sovereign Gateway',
    },
    {
      icon: GitBranch,
      title: 'Industry & Logistics',
      body: 'Supply chain visibility, customs data federation, and cross-border trade facilitation.',
      tag: 'Trade Orchestration',
    },
  ];

  return (
    <Wrap bg="gray" id="sectors">
      <FadeUp className="text-center mb-14">
        <Eyebrow>Sector Agnostic</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'One Framework, '}
          <span style={{ color: TEAL }}>Any Sector.</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[540px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          SpeedyMesh is not limited to health. It is a horizontal data
          infrastructure applicable across sectors wherever federated, sovereign
          data exchange is needed.
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4"
      >
        {sectors.map((s) => (
          <motion.div
            key={s.title}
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
              Sector-Agnostic by Design
            </h3>
            <p
              className="text-[14px] leading-[22.75px]"
              style={{ color: '#3d4949' }}
            >
              Our core architecture doesn&apos;t care if it&apos;s processing
              kilowatt-hours or patient IDs. It cares about security, speed, and
              integrity. Deploy once, scale everywhere.
            </p>
          </div>
          <TealBtn>View Technical Docs</TealBtn>
        </div>
      </FadeUp>
    </Wrap>
  );
}

/* ── Globally Validated ──────────────────────────────────────── */
function GloballyValidated() {
  return (
    <Wrap bg="gray">
      <FadeUp>
        <Eyebrow>Institutional Trust</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Globally '}
          <span style={{ color: TEAL }}>Validated</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[520px] mb-12"
          style={{ color: '#3d4949' }}
        >
          Recognised by the world&apos;s leading technology and development
          institutions for innovation and real-world impact.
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
              Future of Government Awards – 2025
            </span>
          </div>

          <h3
            className="text-[22px] font-bold mb-4 leading-snug"
            style={{ color: DARK }}
          >
            2nd Place — Highly Commended for Open Source Reuse
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-8 flex-1"
            style={{ color: '#3d4949' }}
          >
            One of the most prestigious global competitions for innovative
            digital government. SpeedyMesh recognised for enabling sovereign
            data ecosystems through open-source technology, competing globally
            against governments and tech companies.
          </p>

          <p className="text-[13px] font-medium" style={{ color: TEAL }}>
            Institutional Validation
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
              ESA &amp; GDHub Space &amp; Global Health
            </span>
          </div>

          <h3
            className="text-[22px] font-bold mb-4 leading-snug"
            style={{ color: DARK }}
          >
            1st Prize — Best Idea (Vector Space)
          </h3>
          <p
            className="text-[14px] leading-[22.75px] mb-8 flex-1"
            style={{ color: '#3d4949' }}
          >
            Demonstrated how ESA satellite earth observation data can be
            integrated into SpeedyMesh for continental health surveillance,
            correlating environmental events with disease outbreaks at
            continental scale.
          </p>

          <div className="flex items-end justify-between">
            <div>
              <p
                className="text-[10px] font-bold tracking-[1.5px] uppercase mb-1"
                style={{ color: DARK }}
              >
                Technical Scope
              </p>
              <p className="text-[13px]" style={{ color: '#3d4949' }}>
                Continental Surveillance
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
  const orgs = ['African Union', 'Govt of Cameroon'];
  return (
    <Wrap bg="gray">
      <FadeUp className="text-center mb-14">
        <Eyebrow>Ecosystem Integrity</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Trusted & '}
          <span style={{ color: TEAL }}>Adopted By</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[540px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          The SpeedyMesh provides the technical foundation for complex data
          ecosystems, enabling secure, sovereign information exchange regardless
          of the industrial domain.
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-2 md:grid-cols-4 gap-8"
      >
        {orgs.map((org) => (
          <motion.div
            key={org}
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
  const cases = [
    {
      tags: ['Pandemic', 'Surveillance'],
      title: 'RePAN',
      body: 'Regional Pandemic Analytics Network. Real-time surveillance across cross-border zones, enabling rapid response and predictive modeling.',
    },
    {
      tags: ['One Health', 'AU-Wide'],
      title: 'AU-DOHP',
      body: 'AU Digital One Health Platform connecting human, animal, and environmental data to mitigate zoonotic risks and climate health impacts.',
    },
    {
      tags: ['Research', 'Interoperable'],
      title: 'COHIS',
      body: 'Collaborative Health Information Systems for multi-national research and coordination, breaking down data silos across border lines.',
    },
    {
      tags: ['Regional', 'Security'],
      title: 'ICGLR DB',
      body: 'Inter-regional database for health security and peace-building initiatives, providing the data foundation for stability in the Great Lakes region.',
    },
  ];

  return (
    <Wrap id="track-record">
      <FadeUp className="text-center mb-14">
        <Eyebrow>Institutional Implementation</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Proven '}
          <span style={{ color: TEAL }}>Track Record</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[520px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          Live deployments delivering measurable outcomes in real, complex
          environments across Africa, and expanding globally.
        </p>
      </FadeUp>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {cases.map((c) => (
          <motion.div
            key={c.title}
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
              <button
                className="text-[11px] font-bold tracking-[1.5px] uppercase flex items-center gap-2"
                style={{ color: TEAL }}
                aria-label={`Read case study: ${c.title}`}
              >
                Read Case Study
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        ))}
      </motion.div>
    </Wrap>
  );
}

/* ── Real Infrastructure ─────────────────────────────────────── */
function RealInfra() {
  const caps = [
    {
      Icon: WifiOff,
      title: 'Offline-First Resilience',
      body: 'Engineered to maintain full operational integrity during intermittent or total network isolation. Data syncs automatically once connectivity is restored.',
    },
    {
      Icon: GitBranch,
      title: 'Multi-Point Ready',
      body: 'Deploy distributed nodes across varied topographies. Unified control with localised execution ensures edge computing performance where it matters most.',
    },
    {
      Icon: Activity,
      title: 'Smart Streaming',
      body: 'Adaptive data pipelines that throttle based on available bandwidth, prioritising critical telemetry and metadata to prevent infrastructure congestion.',
    },
    {
      Icon: Lock,
      title: 'Fully Sovereign',
      body: 'Total ownership of your data stacks. No phone-home telemetry. Zero-trust architecture built into the core protocol for absolute privacy.',
    },
    {
      Icon: Puzzle,
      title: 'Plug-and-Play Modules',
      body: 'Extensible framework allowing for rapid integration of sensors, legacy hardware, and custom APIs without overhauling the base kernel.',
    },
    {
      Icon: Code2,
      title: 'Open by Design',
      body: 'Built on transparent standards. Audit every line of code. No vendor lock-in, ever. Future-proof infrastructure for permanent digital assets.',
    },
  ];
  return (
    <Wrap bg="gray">
      <FadeUp className="text-center mb-14">
        <Eyebrow>Framework Capabilities</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[60px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          {'Real Infrastructure for '}
          <span style={{ color: TEAL }}>Real-World Challenges</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[560px] mx-auto"
          style={{ color: '#3d4949' }}
        >
          Designed from the ground up for the constraints of low-resource,
          high-sovereignty environments not retrofitted from cloud-native
          assumptions.
        </p>
      </FadeUp>
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {caps.map((cap) => (
          <motion.div
            key={cap.title}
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
  return (
    <Wrap id="architecture">
      <FadeUp className="mb-12">
        <Eyebrow>How We Deliver</Eyebrow>
        <h2
          className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[62px] tracking-[-1.5px] mb-4"
          style={{ color: DARK }}
        >
          Architecture to
          <br />
          <span style={{ color: TEAL }}>Sustainability.</span>
        </h2>
        <p
          className="text-[16px] leading-[26px] max-w-[480px]"
          style={{ color: '#3d4949' }}
        >
          SpeedyMesh is engineered for the long term — institutions adopt it
          once and build on it for decades.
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
              title="Design"
              body="Architecture, governance frameworks, and implementation roadmaps scoped to your context not a generic template."
            />
          </motion.div>
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[6/span_4]"
          >
            <PhaseCard
              num="02"
              Icon={Wrench}
              title="Build"
              body="Full implementation, system integration, and automation across your domains and member states."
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
              title="Transfer"
              body="Hands-on training, local documentation, and community building so your team owns the platform completely."
            />
          </motion.div>
          <motion.div
            variants={staggerItem}
            className="col-[1/-1] md:col-[5/span_5]"
          >
            <PhaseCard
              num="04"
              Icon={HeartHandshake}
              title="Sustain"
              body="Long-term support, feature evolution, and security hardening as your ecosystem grows."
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
  return (
    <Wrap bg="gray">
      <div className="text-center max-w-[800px] mx-auto">
        <FadeUp>
          <Eyebrow>Join the Movement</Eyebrow>
          <h2
            className="text-[32px] leading-[38px] sm:text-[44px] sm:leading-[50px] lg:text-[60px] lg:leading-[62px] tracking-[-1.5px] mb-6"
            style={{ color: DARK }}
          >
            {'Build the Future of '}
            <span style={{ color: TEAL }}>Data Sovereignty Together.</span>
          </h2>
        </FadeUp>
        <FadeUp delay={0.15}>
          <p
            className="text-[17px] leading-[28px] mb-10"
            style={{ color: '#3d4949' }}
          >
            Join the institutions, governments, and development organisations
            building the next generation of ethical, sovereign data
            infrastructure with SpeedyMesh.
          </p>
          <TealBtn onClick={onGetStarted} size="lg">
            Request A Demo <ArrowRight size={16} />
          </TealBtn>
        </FadeUp>
      </div>
    </Wrap>
  );
}

/* ── Footer ──────────────────────────────────────────────────── */
function Footer() {
  return (
    <footer className="bg-[#f5f6f7] border-t border-gray-200">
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
            Architecting the digital backbone for sovereign nations.
            Transparent, secure, and infinitely scalable.
          </p>
        </div>
        <div>
          <p
            className="text-[12px] font-bold tracking-[0.14em] uppercase mb-4"
            style={{ color: DARK }}
          >
            Germany HQ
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
            Tunisia Office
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
            Connect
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
            Bringing data together, without taking it away.
          </p>
          <div className="flex items-center gap-6">
            <a href="#" className="text-[13px]" style={{ color: '#3d4949' }}>
              Privacy Policy
            </a>
            <a href="#" className="text-[13px]" style={{ color: '#3d4949' }}>
              Terms of Service
            </a>
            <p className="text-[13px]" style={{ color: '#3d4949' }}>
              © 2026 SpeedyMesh. All rights reserved.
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
    <div className={`${sourceSans.className} min-h-screen bg-white`}>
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
            src="/speedymesh/speedymesh.png"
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
