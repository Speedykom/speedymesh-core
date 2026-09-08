import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { CheckCircle, User, Mail, Clock } from 'lucide-react';
import {
  useGetUserQuery,
  useSendEmailOtpMutation,
  useVerifyEmailOtpMutation,
} from '@/modules/user/user';
import { selectCurrentUser, setUserEmail } from '@/modules/auth/auth';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Input from '@/common/components/ui/Input/Input';
import { cn } from '@/common/utils';

/**
 * Reusable "Personal Information" card: read-only username + editable email
 * with the OTP email-verification flow. Self-contained (fetches its own data
 * and reads the current user from Redux), so any role's profile page can drop
 * it in without wiring props.
 */
const PersonalInformationSection = () => {
  const [editEmail, setEditEmail] = useState(false);
  const [emailValue, setEmailValue] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [verifyStep, setVerifyStep] = useState<'none' | 'sent' | 'code'>(
    'none'
  );
  const [pendingEmail, setPendingEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpTimer, setOtpTimer] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [resendNotice, setResendNotice] = useState('');
  const [emailUpdated, setEmailUpdated] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const currentUser = useSelector(selectCurrentUser);
  const dispatch = useDispatch();
  const { t } = useTranslation();
  const myId = currentUser?.id || '';

  const { data: userData, refetch: refetchUser } = useGetUserQuery(myId, {
    skip: !myId,
  });
  const [sendEmailOtp] = useSendEmailOtpMutation();
  const [verifyEmailOtp] = useVerifyEmailOtpMutation();

  const displayUsername =
    userData?.username ?? currentUser?.preferred_username ?? '';
  const displayEmail = userData?.email ?? currentUser?.email ?? '';

  useEffect(() => {
    if (editEmail) return;
    const email = userData?.email ?? currentUser?.email ?? '';
    if (email) {
      setEmailValue(email);
    }
  }, [userData, currentUser, editEmail]);

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setOtpTimer(600);
    timerRef.current = setInterval(() => {
      setOtpTimer((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current!);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const handleSaveEmail = async () => {
    if (!emailValue || emailValue === displayEmail) {
      setEditEmail(false);
      return;
    }
    setIsSavingEmail(true);
    try {
      const name =
        `${(currentUser as any)?.given_name ?? ''} ${(currentUser as any)?.family_name ?? ''}`.trim() ||
        displayUsername;
      await sendEmailOtp({ userId: myId, newEmail: emailValue, name }).unwrap();
      setPendingEmail(emailValue);
      setVerifyStep('sent');
      setOtp('');
      startTimer();
    } catch {
      toast.error(t('user.profile.verify.errors.sendFailed'));
    } finally {
      setIsSavingEmail(false);
    }
  };

  const handleResendOtp = async () => {
    setIsResending(true);
    setResendNotice('');
    setVerifyError('');
    try {
      const name =
        `${(currentUser as any)?.given_name ?? ''} ${(currentUser as any)?.family_name ?? ''}`.trim() ||
        displayUsername;
      await sendEmailOtp({
        userId: myId,
        newEmail: pendingEmail,
        name,
      }).unwrap();
      startTimer();
      setResendNotice(t('user.profile.verify.codeResent'));
    } catch {
      setVerifyError(t('user.profile.verify.errors.resendFailed'));
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyOtp = async () => {
    setVerifyError('');
    if (otp.length !== 6) {
      setVerifyError(t('user.profile.verify.errors.enterCode'));
      return;
    }
    try {
      await verifyEmailOtp({ userId: myId, otp }).unwrap();
      setEmailUpdated(pendingEmail);
      // Reflect the new email immediately without requiring a re-login:
      // currentUser is derived from the JWT, which only refreshes on login.
      dispatch(setUserEmail(pendingEmail));
      setEmailValue(pendingEmail);
      setVerifyStep('none');
      setEditEmail(false);
      setOtp('');
      setResendNotice('');
      if (timerRef.current) clearInterval(timerRef.current);
      refetchUser();
    } catch (err: any) {
      // Show the error inline in the modal (a toast would sit behind the
      // dimmed backdrop and be invisible). Map the status to a translated key.
      const statusCode = err?.status;
      setVerifyError(
        statusCode === 409
          ? t('user.profile.verify.errors.emailInUse')
          : statusCode === 400
            ? t('user.profile.verify.errors.invalidCode')
            : t('user.profile.verify.errors.updateFailed')
      );
    }
  };

  const handleCancelVerify = () => {
    setVerifyStep('none');
    setEditEmail(false);
    setOtp('');
    setVerifyError('');
    setResendNotice('');
    if (timerRef.current) clearInterval(timerRef.current);
    // restore original email in the input
    setEmailValue(displayEmail);
  };

  return (
    <>
      <div className="border border-gray-200 rounded-lg p-6 mb-6 bg-white">
        <h2 className="text-base font-semibold text-gray-900 mb-4">
          {t('user.profile.personalInfo')}
        </h2>

        {/* Username */}
        <div className="mb-5">
          <label className="block text-sm text-gray-700 mb-1">
            {t('user.profile.usernameLabel')}{' '}
            <span className="text-gray-400 text-xs">
              {t('user.profile.usernameCannotChange')}
            </span>
          </label>
          <Input
            type="text"
            value={displayUsername}
            readOnly
            leadingIcon={<User className="w-4 h-4" />}
            hint={t('user.profile.usernameHelp')}
            inputClassName="bg-gray-50 text-gray-600 cursor-not-allowed"
          />
        </div>

        {/* Email Address */}
        <div>
          <label className="block text-sm text-gray-700 mb-1">
            {t('user.profile.emailAddress')}
          </label>
          <div className="flex items-center gap-3">
            <Input
              type="email"
              value={emailValue}
              readOnly={!editEmail}
              onChange={(e) => setEmailValue(e.target.value)}
              leadingIcon={<Mail className="w-4 h-4" />}
              className="flex-1"
              inputClassName={
                editEmail
                  ? 'border-primary'
                  : 'bg-gray-50 text-gray-600 cursor-not-allowed'
              }
            />
            {editEmail ? (
              <div className="flex gap-2 flex-shrink-0">
                <button
                  onClick={handleSaveEmail}
                  disabled={isSavingEmail}
                  className="text-xs px-3 py-2 bg-primary text-white rounded-md hover:bg-primary/90 transition-colors disabled:opacity-60"
                >
                  {t('user.profile.save')}
                </button>
                <button
                  onClick={() => {
                    setEditEmail(false);
                    setEmailValue(userData?.email ?? '');
                  }}
                  className="text-xs px-3 py-2 text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
                >
                  {t('user.profile.cancel')}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setEditEmail(true)}
                className="text-xs text-primary font-medium hover:text-primary/80 transition-colors flex-shrink-0 px-1"
              >
                {t('user.profile.edit')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Email verification modal */}
      {verifyStep !== 'none' && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-8 relative">
            {/* Close */}
            <button
              onClick={handleCancelVerify}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors text-xl leading-none"
            >
              ✕
            </button>

            {/* Icon */}
            <div className="flex justify-center mb-5">
              <div className="w-16 h-16 rounded-full bg-blue-50 flex items-center justify-center">
                <Mail className="w-8 h-8 text-blue-500" />
              </div>
            </div>

            <h2 className="text-xl font-bold text-gray-900 text-center mb-1">
              {t('user.profile.verify.title')}
            </h2>
            <p className="text-sm text-gray-500 text-center mb-6">
              {t('user.profile.verify.sentTo')}{' '}
              <strong className="text-gray-800">{pendingEmail}</strong>
            </p>

            {verifyStep === 'sent' ? (
              /* Step 1 — code sent notice */
              <>
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-6 text-center">
                  <Clock className="w-5 h-5 text-blue-500 mx-auto mb-2" />
                  <p className="text-sm text-blue-700">
                    {t('user.profile.verify.checkInbox')}
                  </p>
                  <p className="text-sm text-blue-500 font-medium mt-1">
                    {t('user.profile.verify.expiresIn')}{' '}
                    <strong>{formatTimer(otpTimer)}</strong>
                  </p>
                </div>
                <button
                  onClick={() => setVerifyStep('code')}
                  className="w-full py-3 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors mb-3"
                >
                  {t('user.profile.verify.iHaveCode')}
                </button>
                <button
                  onClick={handleCancelVerify}
                  className="w-full py-2.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  {t('user.profile.cancel')}
                </button>
              </>
            ) : (
              /* Step 2 — code entry */
              <>
                <div className="mb-5">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('user.profile.verify.enterCode')}
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (verifyError) setVerifyError('');
                      if (resendNotice) setResendNotice('');
                    }}
                    placeholder="000000"
                    aria-invalid={!!verifyError}
                    aria-describedby={verifyError ? 'otp-error' : undefined}
                    inputClassName={cn(
                      'text-center text-3xl tracking-[0.6em] font-mono py-3 text-gray-400 placeholder-gray-200',
                      verifyError &&
                        'border-red-400 focus:border-red-400 focus:ring-red-400'
                    )}
                  />
                  {verifyError && (
                    <p
                      id="otp-error"
                      role="alert"
                      className="mt-2 text-sm text-red-600 text-center"
                    >
                      {verifyError}
                    </p>
                  )}
                  {!verifyError && resendNotice && (
                    <p
                      role="status"
                      className="mt-2 text-sm text-[#5ca69e] text-center"
                    >
                      {resendNotice}
                    </p>
                  )}
                </div>
                <p className="text-sm text-gray-500 text-center mb-6">
                  {t('user.profile.verify.didntReceive')}{' '}
                  <button
                    onClick={handleResendOtp}
                    disabled={isResending}
                    className="text-primary font-medium hover:underline disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-1"
                  >
                    {isResending && (
                      <svg
                        className="animate-spin w-3 h-3"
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
                    )}
                    {t('user.profile.verify.sendAgain')}
                  </button>
                </p>
                <button
                  onClick={handleVerifyOtp}
                  className="w-full py-3 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors mb-3 flex items-center justify-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  {t('user.profile.verify.verifyEmail')}
                </button>
                <button
                  onClick={() => {
                    setVerifyError('');
                    setVerifyStep('sent');
                  }}
                  className="w-full py-2.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  {t('user.profile.verify.back')}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {emailUpdated && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('user.profile.verify.successTitle')}
          message={t('user.profile.verify.successMessage')}
          detail={emailUpdated}
          confirmLabel={t('buttons.close')}
          onClose={() => setEmailUpdated(null)}
        />
      )}
    </>
  );
};

export default PersonalInformationSection;
