import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = { code: string };

// Body of the "something went wrong" toast: the support code the backend put
// on the response (its request id), with a button that copies it, so a user can
// hand support the one string that finds the request in nginx and Django logs.
const SupportCodeToast: React.FC<Props> = ({ code }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div data-testid="api-error-toast">
      <p>{t('apiError.supportCode', { code })}</p>
      <button
        type="button"
        onClick={copy}
        className="mt-2 text-sm underline"
        data-testid="api-error-copy"
      >
        {copied ? t('apiError.copied') : t('apiError.copyCode')}
      </button>
    </div>
  );
};

export default SupportCodeToast;
