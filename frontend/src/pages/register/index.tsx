import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import {
  Mail,
  Shield,
  Building2,
  Users,
  Eye,
  EyeOff,
  Check,
  Globe,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Lock,
} from 'lucide-react';
import {
  useValidateInvitationQuery,
  useAcceptInvitationMutation,
} from '@/modules/public/publicApi';

const ROLE_ICONS: Record<string, React.ReactNode> = {
  organization_admin: <Building2 size={16} />,
  team_admin: <Users size={16} />,
  standard_user: <Shield size={16} />,
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-[11px] font-semibold tracking-wider text-gray-500 mb-1.5 uppercase">
      {children}
    </label>
  );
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

function SkeletonLine({ className = '' }: { className?: string }) {
  return <div className={`bg-white/20 rounded animate-pulse ${className}`} />;
}

function LoadingSkeleton() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <div className="lg:w-[38%] bg-gradient-to-br from-[#5ca69e] to-[#3a7a72] p-10 flex flex-col justify-between">
        <SkeletonLine className="w-20 h-20 rounded-xl" />
        <div className="space-y-4 mt-12">
          <SkeletonLine className="w-32 h-4 rounded" />
          <SkeletonLine className="w-56 h-8 rounded" />
          <SkeletonLine className="w-full h-4 rounded" />
          <SkeletonLine className="w-4/5 h-4 rounded" />
        </div>
        <SkeletonLine className="w-full h-32 rounded-xl mt-10" />
      </div>
      <div className="lg:w-[62%] bg-white p-10 flex flex-col justify-center">
        <div className="max-w-[480px] mx-auto w-full space-y-5">
          <SkeletonLine className="w-48 h-7 rounded bg-gray-100" />
          <SkeletonLine className="w-64 h-4 rounded bg-gray-100" />
          {[1, 2, 3, 4, 5].map((i) => (
            <SkeletonLine
              key={i}
              className="w-full h-12 rounded-lg bg-gray-100"
            />
          ))}
          <SkeletonLine className="w-full h-12 rounded-lg bg-gray-200" />
        </div>
      </div>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <div className="lg:w-[38%] bg-gradient-to-br from-[#5ca69e] to-[#3a7a72] flex flex-col items-center justify-center p-10">
        <Image
          src="/speedymesh/speedymesh.png"
          alt="SpeedyMesh"
          width={100}
          height={100}
          className="object-contain mb-8 drop-shadow-md rounded-2xl bg-white p-2"
        />
        <p className="text-white/80 text-[15px] text-center">SpeedyMesh</p>
      </div>
      <div className="lg:w-[62%] bg-white flex items-center justify-center p-10">
        <div className="max-w-[420px] w-full text-center">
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
    </div>
  );
}

function SuccessState() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <div className="lg:w-[38%] bg-gradient-to-br from-[#5ca69e] to-[#3a7a72] flex flex-col items-center justify-center p-10">
        <Image
          src="/speedymesh/speedymesh.png"
          alt="SpeedyMesh"
          width={100}
          height={100}
          className="object-contain mb-8 drop-shadow-md rounded-2xl bg-white p-2"
        />
        <p className="text-white/80 text-[15px] text-center">SpeedyMesh</p>
      </div>
      <div className="lg:w-[62%] bg-white flex items-center justify-center p-10">
        <div className="max-w-[420px] w-full text-center">
          <div className="w-20 h-20 rounded-full bg-[#eef5f4] border border-[#5ca69e]/30 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 size={36} className="text-[#5ca69e]" />
          </div>
          <h2 className="text-[26px] font-bold text-gray-900 mb-3">
            {t('register.successTitle')}
          </h2>
          <p className="text-[14.5px] text-gray-500 mb-8 leading-relaxed">
            {t('register.successMessage')}
          </p>
          <button
            onClick={() => router.push('/')}
            className="w-full py-3.5 bg-[#5ca69e] hover:bg-[#4f928a] text-white rounded-xl text-[15px] font-semibold transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            {t('register.goToLogin')}
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const token =
    typeof router.query.token === 'string' ? router.query.token : '';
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

  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [success, setSuccess] = useState(false);

  const {
    data: invitation,
    isLoading: validating,
    error: validationError,
  } = useValidateInvitationQuery(token, { skip: !token });

  const [acceptInvitation, { isLoading: submitting }] =
    useAcceptInvitationMutation();

  const passwordChecks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
  };

  const passwordValid = Object.values(passwordChecks).every(Boolean);

  useEffect(() => {
    setFieldError('');
  }, [username, password, confirmPassword]);

  if (!token || validationError) {
    const errMsg =
      (validationError as any)?.data?.error ?? t('register.invalidToken');
    return <ErrorState message={errMsg} />;
  }

  if (validating) return <LoadingSkeleton />;
  if (success) return <SuccessState />;
  if (!invitation) return null;

  const roleLabel = t(`roleLabels.${invitation.invited_role}`, {
    defaultValue: invitation.invited_role,
  });

  const isOrgRole = invitation.invited_role === 'organization_admin';
  const isTeamRole = invitation.invited_role === 'team_admin';
  const targetLabel = isOrgRole
    ? t('register.labelOrg')
    : isTeamRole
      ? t('register.labelTeam')
      : null;
  const targetIcon = isOrgRole ? <Building2 size={16} /> : <Users size={16} />;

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

    try {
      await acceptInvitation({
        token,
        username,
        firstName,
        lastName,
        password,
      }).unwrap();
      setSuccess(true);
    } catch (err: any) {
      const msg = err?.data?.error ?? '';
      if (msg.toLowerCase().includes('username')) {
        setFieldError(t('register.errorUsernameTaken'));
      } else {
        setFieldError(msg || t('register.errorGeneric'));
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row font-[Poppins,sans-serif]">
      <div className="lg:w-[38%] bg-gradient-to-br from-[#5ca69e] to-[#3a7a72] flex flex-col p-8 lg:p-12">
        <div className="flex flex-col items-start mb-auto">
          <Image
            src="/speedymesh/speedymesh.png"
            alt="SpeedyMesh"
            width={200}
            height={200}
            className="object-contain rounded-3xl shadow-xl bg-white p-3"
          />
        </div>

        <div className="mt-14 mb-10">
          <span className="inline-block text-[11px] font-bold tracking-widest text-white/70 uppercase bg-white/10 px-3 py-1.5 rounded-full mb-5">
            {t('register.badge')}
          </span>
          <h1 className="text-[32px] lg:text-[36px] font-extrabold text-white leading-tight mb-4">
            {t('register.headline')}
          </h1>
          <p className="text-[14px] text-white/70 leading-relaxed max-w-[340px]">
            {t('register.subheadline')}
          </p>
        </div>

        <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-5 space-y-4">
          <p className="text-[11px] font-bold tracking-widest text-white/60 uppercase">
            {t('register.invitationDetails')}
          </p>
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Mail size={15} className="text-white" />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
                {t('register.labelEmail')}
              </p>
              <p className="text-[14px] font-semibold text-white break-all">
                {invitation.invited_email}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
              <span className="text-white">
                {ROLE_ICONS[invitation.invited_role] ?? <Shield size={15} />}
              </span>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
                {t('register.labelRole')}
              </p>
              <p className="text-[14px] font-semibold text-white">
                {roleLabel}
              </p>
            </div>
          </div>
          {invitation.target_name && targetLabel && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="text-white">{targetIcon}</span>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
                  {targetLabel}
                </p>
                <p className="text-[14px] font-semibold text-white">
                  {invitation.target_name}
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="text-[13px] text-white/50 mt-6">
          {t('register.alreadyHaveAccount')}{' '}
          <Link
            href="/"
            className="text-white font-medium underline underline-offset-2 hover:text-white/80 transition-colors"
          >
            {t('register.signIn')}
          </Link>
        </p>
      </div>

      <div className="lg:w-[62%] bg-white flex flex-col">
        <div className="flex items-center justify-end px-8 py-5 border-b border-gray-100">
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
        </div>

        <div className="flex-1 flex items-start lg:items-center justify-center px-6 py-10 overflow-y-auto">
          <div className="w-full max-w-[500px]">
            <h2 className="text-[24px] font-bold text-gray-900 mb-1">
              {t('register.formTitle')}
            </h2>
            <p className="text-[14px] text-gray-500 mb-8">
              {t('register.formSubtitle')}
            </p>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <FieldLabel>{t('register.emailAddressLabel')}</FieldLabel>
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
                  {t('register.emailNote')}
                </p>
              </div>

              <div>
                <FieldLabel>
                  {t('register.usernameLabel')}{' '}
                  <span className="text-red-400 normal-case">*</span>
                </FieldLabel>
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
                    placeholder={t('register.usernamePlaceholder')}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <FieldLabel>
                    {t('register.firstNameLabel')}{' '}
                    <span className="text-red-400 normal-case">*</span>
                  </FieldLabel>
                  <InputBase
                    type="text"
                    placeholder="John"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    autoComplete="given-name"
                  />
                </div>
                <div>
                  <FieldLabel>
                    {t('register.lastNameLabel')}{' '}
                    <span className="text-red-400 normal-case">*</span>
                  </FieldLabel>
                  <InputBase
                    type="text"
                    placeholder="Doe"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    autoComplete="family-name"
                  />
                </div>
              </div>

              <div>
                <FieldLabel>
                  {t('register.passwordLabel')}{' '}
                  <span className="text-red-400 normal-case">*</span>
                </FieldLabel>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                    <Lock size={15} />
                  </div>
                  <InputBase
                    type={showPassword ? 'text' : 'password'}
                    placeholder={t('register.passwordPlaceholder')}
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
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-3">
                  {(
                    [
                      [passwordChecks.length, t('register.req8chars')],
                      [passwordChecks.uppercase, t('register.reqUppercase')],
                      [passwordChecks.lowercase, t('register.reqLowercase')],
                      [passwordChecks.number, t('register.reqNumber')],
                    ] as [boolean, string][]
                  ).map(([ok, label]) => (
                    <div key={label} className="flex items-center gap-1.5">
                      <div
                        className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${ok ? 'bg-[#5ca69e]' : 'bg-gray-200'}`}
                      >
                        {ok && (
                          <Check
                            size={10}
                            strokeWidth={3}
                            className="text-white"
                          />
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

              <div>
                <FieldLabel>
                  {t('register.confirmPasswordLabel')}{' '}
                  <span className="text-red-400 normal-case">*</span>
                </FieldLabel>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                    <Lock size={15} />
                  </div>
                  <InputBase
                    type={showConfirm ? 'text' : 'password'}
                    placeholder={t('register.confirmPasswordPlaceholder')}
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

              {fieldError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                  <AlertCircle
                    size={15}
                    className="text-red-500 flex-shrink-0"
                  />
                  <p className="text-[13px] text-red-600">{fieldError}</p>
                </div>
              )}

              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                <AlertCircle
                  size={15}
                  className="text-amber-500 flex-shrink-0 mt-0.5"
                />
                <p className="text-[12.5px] text-amber-700 leading-relaxed">
                  {t('register.infoNote')}
                </p>
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  !username ||
                  !firstName ||
                  !lastName ||
                  !passwordValid ||
                  password !== confirmPassword
                }
                className="w-full py-3.5 bg-[#4F46E5] hover:bg-[#4338ca] text-white rounded-xl text-[15px] font-semibold transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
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
                    {t('register.submitButton')}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
