import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { CheckCircle, User, Mail, Clock, Lock } from 'lucide-react';
import {
  useGetUserQuery,
  useSendEmailOtpMutation,
  useVerifyEmailOtpMutation,
} from '@/modules/user/user';
import { selectCurrentUser, setUserEmail } from '@/modules/auth/auth';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Button from '@/common/components/ui/Button';
import Modal from '@/common/components/ui/Modal';
import Input from '@/common/components/ui/Input/Input';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { cn } from '@/common/utils';

/**
 * Reusable "Personal Information" card: read-only username + editable email
 * with the OTP email-verification flow. Self-contained (fetches its own data
 * and reads the current user from Redux), so any role's profile page can drop
 * it in without wiring props.
 */
// The send-otp error codes the backend returns, mapped to translated messages.
const SEND_OTP_ERROR_KEYS: Record<string, string> = {
  current_password_required: 'user.profile.verify.currentPasswordRequired',
  current_password_incorrect:
    'user.profile.verify.errors.currentPasswordIncorrect',
  otp_required: 'user.profile.verify.errors.otpRequired',
  too_many_password_attempts:
    'user.profile.verify.errors.tooManyPasswordAttempts',
  no_local_password: 'user.profile.verify.errors.noLocalPassword',
  verification_unavailable:
    'user.profile.verify.errors.verificationUnavailable',
  email_send_failed: 'user.profile.verify.errors.emailSendFailed',
};

const PersonalInformationSection = () => {
  const [editEmail, setEditEmail] = useState(false);
  const [emailValue, setEmailValue] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [currentOtp, setCurrentOtp] = useState('');
  const [needsCurrentOtp, setNeedsCurrentOtp] = useState(false);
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
  const [saveEmailError, setSaveEmailError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const currentUser = useSelector(selectCurrentUser);
  const dispatch = useDispatch();
  const { t, i18n } = useTranslation();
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

  const startTimer = (seconds = 600) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setOtpTimer(seconds);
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

  const sendOtpErrorMessage = (err: any, fallbackKey: string) =>
    t(SEND_OTP_ERROR_KEYS[err?.data?.code] ?? fallbackKey);

  const clearCurrentCredentials = () => {
    setCurrentPassword('');
    setCurrentOtp('');
    setNeedsCurrentOtp(false);
  };

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const handleSaveEmail = async () => {
    setSaveEmailError(null);
    // Keycloak emails are lowercase.
    const newEmail = emailValue.trim().toLowerCase();
    if (!newEmail || newEmail === displayEmail.toLowerCase()) {
      setEditEmail(false);
      clearCurrentCredentials();
      return;
    }
    if (!currentPassword) {
      setSaveEmailError(t('user.profile.verify.currentPasswordRequired'));
      return;
    }
    setIsSavingEmail(true);
    try {
      const name =
        `${(currentUser as any)?.given_name ?? ''} ${(currentUser as any)?.family_name ?? ''}`.trim() ||
        displayUsername;
      const sent = await sendEmailOtp({
        userId: myId,
        newEmail,
        currentPassword,
        ...(currentOtp ? { currentOtp } : {}),
        name,
        // Switching language here never reaches Keycloak, so the backend
        // cannot read it from the user's locale.
        user_language: (i18n.language || 'en').slice(0, 2).toUpperCase(),
      }).unwrap();
      // The backend remembers the check for resends; drop the password now.
      clearCurrentCredentials();
      setPendingEmail(newEmail);
      setVerifyStep('sent');
      setOtp('');
      startTimer(sent.expiresIn);
    } catch (err: any) {
      if (err?.data?.code === 'otp_required') setNeedsCurrentOtp(true);
      setSaveEmailError(
        sendOtpErrorMessage(err, 'user.profile.verify.errors.sendFailed')
      );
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
      const sent = await sendEmailOtp({
        userId: myId,
        newEmail: pendingEmail,
        name,
      }).unwrap();
      // The same code is sent again, so the countdown keeps its expiry.
      startTimer(sent.expiresIn);
      setResendNotice(t('user.profile.verify.codeResent'));
    } catch (err: any) {
      setVerifyError(
        sendOtpErrorMessage(err, 'user.profile.verify.errors.resendFailed')
      );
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
      clearCurrentCredentials();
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
    clearCurrentCredentials();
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
            {!editEmail && (
              <Button
                variant="link"
                size="sm"
                onClick={() => {
                  setEditEmail(true);
                  setSaveEmailError(null);
                }}
                className="flex-shrink-0"
              >
                {t('buttons.edit')}
              </Button>
            )}
          </div>
          {editEmail && (
            <Input
              type="password"
              label={t('user.profile.verify.currentPassword')}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              leadingIcon={<Lock className="w-4 h-4" />}
              className="mt-3"
            />
          )}
          {editEmail && needsCurrentOtp && (
            <Input
              label={t('user.profile.verify.authenticatorCode')}
              value={currentOtp}
              onChange={(e) => setCurrentOtp(e.target.value.trim())}
              inputMode="numeric"
              autoComplete="one-time-code"
              className="mt-3"
            />
          )}
          {saveEmailError && (
            <InlineAlert
              variant="error"
              message={saveEmailError}
              onDismiss={() => setSaveEmailError(null)}
              className="mt-3"
            />
          )}
          {/* Save and Cancel come after the password, so it is filled in
              before Save is pressed. */}
          {editEmail && (
            <div className="flex gap-2 mt-3">
              <Button
                variant="primary"
                size="sm"
                loading={isSavingEmail}
                onClick={handleSaveEmail}
              >
                {t('buttons.save')}
              </Button>
              <Button
                variant="neutral"
                size="sm"
                disabled={isSavingEmail}
                onClick={() => {
                  setEditEmail(false);
                  setEmailValue(userData?.email ?? '');
                  clearCurrentCredentials();
                  setSaveEmailError(null);
                }}
              >
                {t('buttons.cancel')}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Email verification modal: the shared popup, which closes with Escape
          and the X. A click on the background does not close it, so a half-typed
          code is not lost by accident. */}
      <Modal
        isOpen={verifyStep !== 'none'}
        onClose={handleCancelVerify}
        title={t('user.profile.verify.title')}
        size="sm"
        closeOnOverlayClick={false}
      >
        <div>
          {/* Icon */}
          <div className="flex justify-center mb-5">
            <div className="w-16 h-16 rounded-full bg-blue-50 flex items-center justify-center">
              <Mail className="w-8 h-8 text-blue-500" />
            </div>
          </div>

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
              <Button
                variant="primary"
                size="lg"
                onClick={() => setVerifyStep('code')}
                className="w-full mb-3"
              >
                {t('user.profile.verify.iHaveCode')}
              </Button>
              <Button
                variant="neutral"
                size="lg"
                onClick={handleCancelVerify}
                className="w-full"
              >
                {t('buttons.cancel')}
              </Button>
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
                    className="mt-2 text-sm text-primary text-center"
                  >
                    {resendNotice}
                  </p>
                )}
              </div>
              <p className="text-sm text-gray-500 text-center mb-6">
                {t('user.profile.verify.didntReceive')}{' '}
                <Button
                  variant="link"
                  size="sm"
                  loading={isResending}
                  onClick={handleResendOtp}
                >
                  {t('user.profile.verify.sendAgain')}
                </Button>
              </p>
              <Button
                variant="primary"
                size="lg"
                icon={CheckCircle}
                onClick={handleVerifyOtp}
                className="w-full mb-3"
              >
                {t('user.profile.verify.verifyEmail')}
              </Button>
              <Button
                variant="neutral"
                size="lg"
                onClick={() => {
                  setVerifyError('');
                  setVerifyStep('sent');
                }}
                className="w-full"
              >
                {t('buttons.back')}
              </Button>
            </>
          )}
        </div>
      </Modal>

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
