import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import {
  Mail,
  Eye,
  EyeOff,
  Check,
  CheckCircle2,
  Globe,
  AlertCircle,
  ArrowRight,
  Lock,
} from 'lucide-react';
import {
  useValidateInvitationQuery,
  useAcceptInvitationMutation,
  InvitationValidateResponse,
} from '@/modules/public/publicApi';
import { getRoleMeta } from '@/modules/public/onboarding-roles';
import { branding } from '@/common/config/branding';

type Step = 'review' | 'setup' | 'complete';

const KNOWN_ROLES = ['organization_admin', 'team_admin', 'standard_user'];

/** Maps an invitation role to a role key we have onboarding copy for. */
function resolveRoleKey(role: string): string {
  return KNOWN_ROLES.includes(role) ? role : 'standard_user';
}

function formatExpiry(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(i18n.language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function InputBase({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`block w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-all disabled:bg-gray-50 disabled:text-gray-400 ${className}`}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Shared full-page states                                             */
/* ------------------------------------------------------------------ */

function LanguageSwitcher() {
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const currentLang = (i18n.language ?? 'en').toUpperCase().slice(0, 2);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node))
        setLangOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={langRef} className="relative">
      <button
        onClick={() => setLangOpen((v) => !v)}
        className="flex items-center gap-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-700 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-gray-100"
      >
        <Globe size={14} />
        <span>{currentLang}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform ${langOpen ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {langOpen && (
        <div className="absolute right-0 mt-1 w-36 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden z-50">
          {[
            { code: 'en', label: 'English' },
            { code: 'fr', label: 'Français' },
          ].map(({ code, label }) => (
            <button
              key={code}
              onClick={() => {
                i18n.changeLanguage(code);
                localStorage.setItem('language', code);
                setLangOpen(false);
              }}
              className={`w-full text-left px-4 py-2.5 text-[13px] transition-colors ${
                i18n.language === code
                  ? 'bg-[#5ca69e]/10 text-[#5ca69e] font-semibold'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center">
      <svg
        className="animate-spin h-8 w-8 text-[#5ca69e]"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
        />
      </svg>
    </div>
  );
}

function ErrorScreen({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center px-4 font-[Poppins,sans-serif]">
      <div className="max-w-[440px] w-full bg-white rounded-2xl shadow-sm border border-gray-200 p-10 text-center">
        <div className="w-16 h-16 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mx-auto mb-5">
          <AlertCircle size={28} className="text-red-500" />
        </div>
        <h2 className="text-[22px] font-bold text-gray-900 mb-3">
          {t('register.invalidToken')}
        </h2>
        <p className="text-[14px] text-gray-500 mb-8">{message}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#5ca69e] hover:bg-[#4f928a] text-white rounded-lg text-[14px] font-medium transition-colors shadow-sm"
        >
          {t('register.signIn')}
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wizard chrome                                                       */
/* ------------------------------------------------------------------ */

function StepDot({
  index,
  label,
  state,
}: {
  index: number;
  label: string;
  state: 'done' | 'active' | 'upcoming';
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`w-12 h-12 rounded-full flex items-center justify-center text-[17px] font-semibold border-2 transition-colors ${
          state === 'upcoming'
            ? 'bg-white border-gray-200 text-gray-400'
            : 'bg-[#5ca69e] border-[#5ca69e] text-white'
        }`}
      >
        {state === 'done' ? <Check size={22} strokeWidth={3} /> : index}
      </div>
      <span
        className={`text-[13.5px] ${
          state === 'upcoming'
            ? 'text-gray-400'
            : 'text-[#3a7a72] font-semibold'
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function Stepper({ current }: { current: Step }) {
  const { t } = useTranslation();
  const order: Step[] = ['review', 'setup', 'complete'];
  const currentIdx = order.indexOf(current);
  const steps = [
    { key: 'review', label: t('onboarding.stepReview') },
    { key: 'setup', label: t('onboarding.stepSetup') },
    { key: 'complete', label: t('onboarding.stepComplete') },
  ];

  const stateFor = (idx: number): 'done' | 'active' | 'upcoming' =>
    idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : 'upcoming';

  return (
    <div className="flex items-start justify-center mb-8">
      {steps.map((s, idx) => (
        <React.Fragment key={s.key}>
          <StepDot index={idx + 1} label={s.label} state={stateFor(idx)} />
          {idx < steps.length - 1 && (
            <div
              className={`h-0.5 w-16 sm:w-24 mt-6 rounded-full transition-colors ${
                idx < currentIdx ? 'bg-[#5ca69e]' : 'bg-gray-200'
              }`}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function WizardShell({
  current,
  children,
}: {
  current: Step;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-gray-100 font-[Poppins,sans-serif]">
      <header className="flex items-center justify-between px-5 sm:px-8 py-4">
        <Image
          src={branding.logos.main}
          alt={branding.appName}
          width={100}
          height={28}
          className="object-contain h-7 w-auto"
          priority
        />
        <LanguageSwitcher />
      </header>

      <main className="px-4 pb-16">
        <div className="max-w-[760px] mx-auto">
          <div className="text-center mb-6">
            <span className="inline-block text-[12px] font-semibold text-[#3a7a72] bg-[#5ca69e]/10 px-3.5 py-1 rounded-full mb-4">
              {t('onboarding.badge')}
            </span>
            <h1 className="text-[28px] sm:text-[32px] font-extrabold text-gray-900 leading-tight mb-2">
              {t('onboarding.welcomeTitle')}
            </h1>
            <p className="text-[14px] text-gray-500">
              {(() => {
                // Always welcome users with the app brand, emphasised in
                // place. Interpolate a marker for {{org}} then split on it so
                // the brand lands exactly where the placeholder sits.
                const MARKER = '__ORG__';
                const [before, after] = t('onboarding.welcomeSubtitle', {
                  org: MARKER,
                }).split(MARKER);
                return (
                  <>
                    {before}
                    <span className="font-semibold text-[#3a7a72]">
                      {branding.appName}
                    </span>
                    {after}
                  </>
                );
              })()}
            </p>
          </div>

          <Stepper current={current} />

          {children}
        </div>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1 — role-aware Review                                          */
/* ------------------------------------------------------------------ */

function InvitationRow({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between px-4 py-3 bg-gray-50 rounded-lg">
      <span className="text-[13px] text-gray-500">{label}</span>
      <span
        className={`text-[13.5px] font-semibold break-all text-right ${
          accent ? 'text-[#3a7a72]' : 'text-gray-900'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function ReviewStep({
  invitation,
  onContinue,
}: {
  invitation: InvitationValidateResponse;
  onContinue: () => void;
}) {
  const { t } = useTranslation();
  const roleKey = resolveRoleKey(invitation.invited_role);
  const meta = getRoleMeta(invitation.invited_role);

  const responsibilities = t(`onboarding.roles.${roleKey}.responsibilities`, {
    returnObjects: true,
  });
  const items: string[] = Array.isArray(responsibilities)
    ? (responsibilities as string[])
    : [];

  return (
    <div className="space-y-5">
      {/* Role card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-7">
        <div className="flex items-start gap-3.5 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#5ca69e]/10 text-[#3a7a72] flex items-center justify-center flex-shrink-0">
            {meta.icon}
          </div>
          <div>
            <h2 className="text-[18px] font-bold text-gray-900 leading-tight">
              {t(`onboarding.roles.${roleKey}.title`)}
            </h2>
            <p className="text-[13px] text-gray-500 mt-0.5">
              {t(`onboarding.roles.${roleKey}.subtitle`)}
            </p>
          </div>
        </div>

        <p className="text-[13.5px] font-semibold text-gray-900 mb-3">
          {t('onboarding.keyResponsibilities')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {items.map((text, i) => (
            <div
              key={i}
              className="flex items-start gap-2.5 px-3.5 py-2.5 bg-gray-50 rounded-lg"
            >
              <CheckCircle2
                size={16}
                className="text-[#5ca69e] flex-shrink-0 mt-0.5"
              />
              <span className="text-[12.5px] text-gray-700 leading-snug">
                {text}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 mt-6">
          <p className="text-[12.5px] text-blue-800 leading-relaxed">
            <span className="font-semibold">
              {t('onboarding.importantLabel')}
            </span>{' '}
            {t('onboarding.importantNote')}
          </p>
        </div>
      </div>

      {/* Invitation details card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-7">
        <h3 className="text-[16px] font-bold text-gray-900 mb-4">
          {t('onboarding.invitationTitle')}
        </h3>
        <div className="space-y-2.5">
          <InvitationRow
            label={t('onboarding.labelEmail')}
            value={invitation.invited_email}
          />
          {invitation.organization_name && (
            <InvitationRow
              label={t('onboarding.labelOrg')}
              value={invitation.organization_name}
            />
          )}
          {invitation.team_name && (
            <InvitationRow
              label={t('onboarding.labelTeam')}
              value={invitation.team_name}
            />
          )}
          <InvitationRow
            label={t('onboarding.labelExpires')}
            value={formatExpiry(invitation.expires_at)}
            accent
          />
        </div>
      </div>

      <button
        onClick={onContinue}
        className="w-full py-3.5 bg-[#5ca69e] hover:bg-[#4f928a] text-white rounded-xl text-[15px] font-semibold transition-colors shadow-sm flex items-center justify-center gap-2"
      >
        {t('onboarding.continueButton')}
        <ArrowRight size={18} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2 — Account setup                                              */
/* ------------------------------------------------------------------ */

function SetupStep({
  invitation,
  token,
  onSuccess,
}: {
  invitation: InvitationValidateResponse;
  token: string;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [fieldError, setFieldError] = useState('');

  const [acceptInvitation, { isLoading: submitting }] =
    useAcceptInvitationMutation();

  const passwordChecks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const passwordScore = Object.values(passwordChecks).filter(Boolean).length;
  const passwordValid = passwordScore === 5;

  // Segmented strength meter: 1 bar (Weak) → 4 bars (Strong).
  const strength =
    password.length === 0
      ? null
      : passwordScore <= 2
        ? {
            bars: 1,
            bar: 'bg-red-500',
            text: 'text-red-500',
            label: t('onboarding.setup.strengthWeak'),
          }
        : passwordScore === 3
          ? {
              bars: 2,
              bar: 'bg-orange-500',
              text: 'text-orange-500',
              label: t('onboarding.setup.strengthFair'),
            }
          : passwordScore === 4
            ? {
                bars: 3,
                bar: 'bg-amber-500',
                text: 'text-amber-500',
                label: t('onboarding.setup.strengthGood'),
              }
            : {
                bars: 4,
                bar: 'bg-green-500',
                text: 'text-green-500',
                label: t('onboarding.setup.strengthStrong'),
              };

  const roleKey = resolveRoleKey(invitation.invited_role);

  useEffect(() => {
    setFieldError('');
  }, [username, password, confirmPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError('');

    if (!username || !firstName || !lastName || !password || !confirmPassword) {
      setFieldError(t('register.errorGeneric'));
      return;
    }
    if (!passwordValid) {
      setFieldError(t('register.errorGeneric'));
      return;
    }
    if (password !== confirmPassword) {
      setFieldError(t('register.passwordMismatch'));
      return;
    }
    if (!agreed) return;

    try {
      await acceptInvitation({
        token,
        username,
        firstName,
        lastName,
        password,
      }).unwrap();
      onSuccess();
    } catch (err: any) {
      const msg = err?.data?.error ?? '';
      if (msg.toLowerCase().includes('username')) {
        setFieldError(t('register.errorUsernameTaken'));
      } else {
        setFieldError(msg || t('register.errorGeneric'));
      }
    }
  };

  const labelCls = 'block text-[12.5px] font-medium text-gray-700 mb-1.5';
  const req = <span className="text-red-500"> *</span>;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Card 1 — Account Information */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-7">
        <h2 className="text-[16px] font-bold text-gray-900 mb-5">
          {t('onboarding.setup.accountInfoTitle')}
        </h2>

        <div className="mb-4">
          <label className={labelCls}>{t('onboarding.setup.emailLabel')}</label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <Mail size={15} />
            </div>
            <InputBase
              type="email"
              value={invitation.invited_email}
              disabled
              className="pl-10"
            />
          </div>
          <p className="text-[12px] text-gray-400 mt-1">
            {t('onboarding.setup.emailNote')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className={labelCls}>
              {t('onboarding.setup.firstNameLabel')}
              {req}
            </label>
            <InputBase
              type="text"
              placeholder={t('onboarding.setup.firstNamePlaceholder')}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoComplete="given-name"
            />
          </div>
          <div>
            <label className={labelCls}>
              {t('onboarding.setup.lastNameLabel')}
              {req}
            </label>
            <InputBase
              type="text"
              placeholder={t('onboarding.setup.lastNamePlaceholder')}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="family-name"
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>
            {t('onboarding.setup.usernameLabel')}
            {req}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </div>
            <InputBase
              type="text"
              placeholder={t('onboarding.setup.usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              className="pl-10"
            />
          </div>
        </div>
      </div>

      {/* Card 2 — Security Information */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-7">
        <h2 className="text-[16px] font-bold text-gray-900 mb-5">
          {t('onboarding.setup.securityInfoTitle')}
        </h2>

        <div className="mb-4">
          <label className={labelCls}>
            {t('onboarding.setup.passwordLabel')}
            {req}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <Lock size={15} />
            </div>
            <InputBase
              type={showPassword ? 'text' : 'password'}
              placeholder={t('onboarding.setup.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="pl-10 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        <div className="mb-4">
          <label className={labelCls}>
            {t('onboarding.setup.confirmLabel')}
            {req}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <Lock size={15} />
            </div>
            <InputBase
              type={showConfirm ? 'text' : 'password'}
              placeholder={t('onboarding.setup.confirmPlaceholder')}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className={`pl-10 pr-10 ${confirmPassword && confirmPassword !== password ? 'border-red-300 focus:border-red-400 focus:ring-red-300' : ''}`}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {confirmPassword && confirmPassword !== password && (
            <p className="text-[12px] text-red-500 mt-1">
              {t('register.passwordMismatch')}
            </p>
          )}
        </div>

        {/* Strength meter */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[12px] font-medium text-gray-600">
              {t('onboarding.setup.strengthLabel')}
            </span>
            {strength && (
              <span className={`text-[12px] font-semibold ${strength.text}`}>
                {strength.label}
              </span>
            )}
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  strength && i < strength.bars ? strength.bar : 'bg-gray-200'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Requirements checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {(
            [
              [passwordChecks.length, t('onboarding.setup.reqLength')],
              [passwordChecks.uppercase, t('onboarding.setup.reqUppercase')],
              [passwordChecks.lowercase, t('onboarding.setup.reqLowercase')],
              [passwordChecks.number, t('onboarding.setup.reqNumber')],
              [passwordChecks.special, t('onboarding.setup.reqSpecial')],
            ] as [boolean, string][]
          ).map(([ok, label]) => (
            <div key={label} className="flex items-center gap-1.5">
              <div
                className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${ok ? 'bg-[#5ca69e]' : 'bg-gray-200'}`}
              >
                {ok && (
                  <Check size={10} strokeWidth={3} className="text-white" />
                )}
              </div>
              <span
                className={`text-[12px] transition-colors ${ok ? 'text-[#5ca69e] font-medium' : 'text-gray-400'}`}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Card 3 — Your Organisation & Team */}
      <div className="bg-[#f2f8f7] border border-[#5ca69e]/20 rounded-2xl p-6 sm:p-7">
        <h2 className="text-[16px] font-bold text-[#2f6a63] mb-4">
          {t('onboarding.setup.orgTeamTitle')}
        </h2>
        <div className="space-y-3.5">
          {invitation.organization_name && (
            <div>
              <p className="text-[12px] text-gray-500">
                {t('onboarding.labelOrg')}
              </p>
              <p className="text-[14px] font-semibold text-gray-900">
                {invitation.organization_name}
              </p>
            </div>
          )}
          {invitation.team_name && (
            <div>
              <p className="text-[12px] text-gray-500">
                {t('onboarding.labelTeam')}
              </p>
              <p className="text-[14px] font-semibold text-gray-900">
                {invitation.team_name}
              </p>
            </div>
          )}
          <div>
            <p className="text-[12px] text-gray-500">
              {t('onboarding.setup.roleLabel')}
            </p>
            <p className="text-[14px] font-semibold text-gray-900">
              {t(`onboarding.roles.${roleKey}.title`)}
            </p>
          </div>
        </div>
      </div>

      {fieldError && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle size={15} className="text-red-500 flex-shrink-0" />
          <p className="text-[13px] text-red-600">{fieldError}</p>
        </div>
      )}

      {/* Terms agreement */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-gray-300 text-[#5ca69e] focus:ring-[#5ca69e] cursor-pointer"
          />
          <span className="text-[13px] text-gray-600 leading-relaxed">
            {t('onboarding.setup.termsPrefix')}{' '}
            <Link
              href="/footer/terms-of-service"
              className="text-[#3a7a72] font-medium hover:underline"
            >
              {t('onboarding.setup.termsLink')}
            </Link>{' '}
            {t('onboarding.setup.termsAnd')}{' '}
            <Link
              href="/footer/privacy"
              className="text-[#3a7a72] font-medium hover:underline"
            >
              {t('onboarding.setup.privacyLink')}
            </Link>
            {t('onboarding.setup.termsSuffix')}
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={
          submitting ||
          !username ||
          !firstName ||
          !lastName ||
          !passwordValid ||
          password !== confirmPassword ||
          !agreed
        }
        className="w-full py-3.5 bg-[#5ca69e] hover:bg-[#4f928a] text-white rounded-xl text-[15px] font-semibold transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? (
          <svg
            className="animate-spin h-5 w-5"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        ) : (
          <>
            <CheckCircle2 size={18} />
            {t('onboarding.setup.submitButton')}
          </>
        )}
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3 — Complete                                                   */
/* ------------------------------------------------------------------ */

function CompleteStep({
  invitation,
}: {
  invitation: InvitationValidateResponse;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const roleKey = resolveRoleKey(invitation.invited_role);
  const orgName = invitation.organization_name;

  return (
    <div className="min-h-screen bg-gray-100 font-[Poppins,sans-serif]">
      <header className="flex items-center px-5 sm:px-8 py-4">
        <Image
          src={branding.logos.main}
          alt={branding.appName}
          width={100}
          height={28}
          className="object-contain h-7 w-auto"
          priority
        />
      </header>

      <main className="px-4 flex items-start justify-center pt-10 sm:pt-16 pb-16">
        <div className="w-full max-w-[440px] bg-white rounded-2xl shadow-sm border border-gray-200 p-8 sm:p-10 text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-5">
            <Check size={30} strokeWidth={3} className="text-green-600" />
          </div>
          <h2 className="text-[24px] font-bold text-gray-900 mb-2">
            {t('onboarding.complete.title')}
          </h2>
          <p className="text-[14px] text-gray-500 mb-7 leading-relaxed">
            {orgName
              ? (() => {
                  const MARKER = '__ORG__';
                  const [before, after] = t('onboarding.complete.message', {
                    org: MARKER,
                  }).split(MARKER);
                  return (
                    <>
                      {before}
                      <span className="font-semibold text-[#3a7a72]">
                        {orgName}
                      </span>
                      {after}
                    </>
                  );
                })()
              : t('onboarding.complete.messageGeneric')}
          </p>

          <div className="bg-[#f2f8f7] rounded-xl p-5 text-left space-y-3.5 mb-7">
            {orgName && (
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-gray-500">
                  {t('onboarding.labelOrg')}
                </span>
                <span className="text-[13.5px] font-semibold text-gray-900">
                  {orgName}
                </span>
              </div>
            )}
            {invitation.team_name && (
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-gray-500">
                  {t('onboarding.labelTeam')}
                </span>
                <span className="text-[13.5px] font-semibold text-gray-900">
                  {invitation.team_name}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-gray-500">
                {t('onboarding.setup.roleLabel')}
              </span>
              <span className="text-[13.5px] font-semibold text-[#3a7a72]">
                {t(`onboarding.roles.${roleKey}.title`)}
              </span>
            </div>
          </div>

          <button
            onClick={() => router.push('/')}
            className="w-full py-3.5 bg-[#5ca69e] hover:bg-[#4f928a] text-white rounded-xl text-[15px] font-semibold transition-colors shadow-sm"
          >
            {t('onboarding.complete.goToLogin')}
          </button>
        </div>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function RegisterPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const token =
    typeof router.query.token === 'string' ? router.query.token : '';

  const [step, setStep] = useState<Step>('review');

  const {
    data: invitation,
    isLoading: validating,
    error: validationError,
  } = useValidateInvitationQuery(token, { skip: !token });

  if (!token || validationError) {
    const errMsg =
      (validationError as any)?.data?.error ?? t('register.invalidToken');
    return <ErrorScreen message={errMsg} />;
  }

  if (validating) return <LoadingScreen />;
  if (!invitation) return null;

  // The Complete step is a standalone success page — no wizard chrome.
  if (step === 'complete') return <CompleteStep invitation={invitation} />;

  return (
    <WizardShell current={step}>
      {step === 'review' && (
        <ReviewStep
          invitation={invitation}
          onContinue={() => setStep('setup')}
        />
      )}
      {step === 'setup' && (
        <SetupStep
          invitation={invitation}
          token={token}
          onSuccess={() => setStep('complete')}
        />
      )}
    </WizardShell>
  );
}
