'use client';

import { useAuth } from '@/common/hooks/use-auth';
import { Button } from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { branding } from '@/common/config/branding';

export default function LoginForm() {
  const { signInWithKeyCloak } = useAuth();
  const { t } = useTranslation();

  return (
    <>
      <div className="font-poppins bg-white hidden md:flex flex-row justify-center items-center h-[80vh] gap-x-16 lg:gap-x-40 px-8 lg:px-24">
        <div className="space-y-8 max-w-xl">
          <div className="space-y-4">
            <h1 className="font-bold text-5xl text-gray-900 ">
              {t('login.WelcomeMessage')}
            </h1>
            <div>
              {branding.appFullName ? (
                <p className="text-gray-600 text-lg leading-relaxed">
                  {branding.appFullName}
                </p>
              ) : (
                <>
                  <p className="text-gray-600 text-lg leading-relaxed">
                    {t('login.WelcomeText')}
                  </p>
                  <p className="text-gray-600 text-lg leading-relaxed">
                    {t('login.WelcomeText2')}
                  </p>
                </>
              )}
            </div>
          </div>
          {/* Keep this stable element identifier. */}
          <Button
            data-testid="login-button"
            type="button"
            className="w-80 bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium"
            onClick={signInWithKeyCloak}
          >
            {t('login.LoginBtn')}
          </Button>
        </div>
        <div>
          <Image
            src={branding.logos.main}
            width={400}
            height={400}
            alt={`${branding.appName} logo`}
          />
        </div>
      </div>

      <div className="flex md:hidden flex-col justify-center items-center h-[80vh] px-6">
        <div className="mb-10">
          <Image
            src={branding.logos.main}
            width={280}
            height={280}
            alt={`${branding.appName} logo`}
          />
        </div>
        <div className="space-y-8 text-center">
          <div className="space-y-4">
            <h1 className="font-bold text-3xl text-gray-900">
              {t('login.WelcomeMessage')}
            </h1>
            <div>
              {branding.appFullName ? (
                <p className="text-gray-600 text-sm leading-relaxed">
                  {branding.appFullName}
                </p>
              ) : (
                <>
                  <p className="text-gray-600 text-sm leading-relaxed">
                    {t('login.WelcomeText')}
                  </p>
                  <p className="text-gray-600 text-sm leading-relaxed">
                    {t('login.WelcomeText2')}
                  </p>
                </>
              )}
            </div>
          </div>
          {/* Keep this stable element identifier. */}
          <Button
            type="button"
            className="w-full max-w-xs bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium"
            onClick={signInWithKeyCloak}
          >
            {t('login.LoginBtn')}
          </Button>
        </div>
      </div>
    </>
  );
}
