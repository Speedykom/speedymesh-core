import React from 'react';
import { useTranslation } from 'react-i18next';

export type SignInFailure = 'network' | 'rejected';

type Props = {
  failure: SignInFailure;
  onRetry: () => void;
};

// Body of the banner shown when the Keycloak code could not be exchanged for a
// session. The user is left on the public landing page, so the message has to
// stay until they act on it, and it offers the one thing that fixes it: a fresh
// redirect to Keycloak, which hands out a new code (the spent or expired one is
// useless). A network failure is worded differently from a backend rejection so
// the user, and support, can tell the two apart.
const SignInFailedToast: React.FC<Props> = ({ failure, onRetry }) => {
  const { t } = useTranslation();

  return (
    <div data-testid="sign-in-failed-toast" data-failure={failure}>
      <p>
        {t(
          failure === 'network'
            ? 'login.signInUnreachable'
            : 'login.signInFailed'
        )}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 text-sm underline"
        data-testid="sign-in-retry"
      >
        {t('login.signInAgain')}
      </button>
    </div>
  );
};

export default SignInFailedToast;
