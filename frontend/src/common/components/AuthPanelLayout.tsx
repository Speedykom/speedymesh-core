'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { branding } from '@/common/config/branding';
import LanguageSwitcher from '@/common/components/LanguageSwitcher';
import { BackButton } from '@/common/components/ui/BackButton';
import { useAuth } from '@/common/hooks/use-auth';

const PARTICLE_COUNT = 70;
const LINK_DISTANCE = 130;
const FALLBACK_PRIMARY = '86 160 154';

type Particle = { x: number; y: number; vx: number; vy: number; r: number };

function primaryChannels() {
  const token = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-primary')
    .trim();
  return token || FALLBACK_PRIMARY;
}

function VisualisationPanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rgb = primaryChannels().split(/\s+/).join(',');

    let particles: Particle[] = [];
    let frame = 0;

    const seed = () => {
      particles = Array.from({ length: PARTICLE_COUNT }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        r: Math.random() * 2 + 0.8,
      }));
    };

    const resize = () => {
      canvas.width =
        canvas.offsetWidth || canvas.parentElement?.offsetWidth || 0;
      canvas.height =
        canvas.offsetHeight || canvas.parentElement?.offsetHeight || 0;
      if (particles.length === 0) seed();
    };

    resize();
    window.addEventListener('resize', resize);

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < LINK_DISTANCE) {
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = `rgba(${rgb},${0.18 * (1 - d / LINK_DISTANCE)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }

      for (const p of particles) {
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        glow.addColorStop(0, `rgba(${rgb},.18)`);
        glow.addColorStop(1, `rgba(${rgb},0)`);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 5, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb},.75)`;
        ctx.fill();

        if (still) continue;
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
      }

      if (!still) frame = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener('resize', resize);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="auth-vis hidden min-[700px]:flex flex-1 relative overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="auth-dot-grid absolute inset-0 pointer-events-none" />
      <div className="auth-scan-line absolute inset-x-0 h-24 pointer-events-none" />
    </div>
  );
}

export type AuthPanelIcon = 'mail' | 'lock';

const ICONS: Record<AuthPanelIcon, JSX.Element> = {
  mail: (
    <path d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
  ),
  lock: (
    <path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
  ),
};

type AuthPanelLayoutProps = {
  icon?: AuthPanelIcon;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
};

export default function AuthPanelLayout({
  icon,
  title,
  subtitle,
  children,
}: AuthPanelLayoutProps) {
  const { t } = useTranslation();
  const { goToLogin } = useAuth();

  return (
    <div className="font-poppins flex min-h-screen overflow-hidden bg-white">
      <VisualisationPanel />
      <div className="auth-divider hidden min-[700px]:block w-px" />

      <div className="flex w-full min-[700px]:w-[580px] min-[700px]:flex-shrink-0 items-center justify-center bg-white px-6 py-10 min-[700px]:px-12">
        <div className="auth-panel w-full mx-auto max-w-[440px]">
          <div className="mb-6">
            <BackButton
              label={t('forgotPassword.request.backToLogin')}
              onClick={goToLogin}
              className="text-sm"
            />
          </div>

          <div className="mb-8">
            <Image
              src={branding.logos.main}
              width={180}
              height={64}
              alt={branding.appName}
              className="h-auto w-auto max-h-16 max-w-[180px] object-contain"
              priority
            />
          </div>

          {icon && (
            <div className="auth-icon-badge mb-5">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {ICONS[icon]}
              </svg>
            </div>
          )}

          <div className="mb-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-1">{title}</h2>
            {subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}
          </div>

          {children}
        </div>
      </div>

      <div className="fixed top-5 right-6 z-50">
        <LanguageSwitcher />
      </div>
    </div>
  );
}
