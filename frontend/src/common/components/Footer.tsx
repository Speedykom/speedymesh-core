import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { MdOutlineCloseFullscreen } from 'react-icons/md';
import { TbMessageChatbot } from 'react-icons/tb';
import DataProductChatUI from './DataProductChatUI';
import {
  useAnalyzeDataProductMutation,
  useGetDataProductPermissionsByIdQuery,
} from '@/modules/data-product/data-product';
import { inter } from '@/lib/typography';
import { DataProductScope } from '@/modules/data-product/interface';

const Footer: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = router.query;

  const [showElement, setShowElement] = useState(false);
  const [aiModelAvailable, setAiModelAvailable] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [checkAvailability] = useAnalyzeDataProductMutation();
  const productId = Array.isArray(id) ? id[0] : id;

  const { data: permissionData } = useGetDataProductPermissionsByIdQuery(
    productId || '',
    {
      skip: !productId,
    }
  );
  const hasPermission = (scope: DataProductScope) => {
    return permissionData?.scopes?.includes(scope);
  };

  const isOwner = () => hasPermission(DataProductScope.own);
  const isEditor = () => hasPermission(DataProductScope.edit);
  const isConsumer = () => hasPermission(DataProductScope.consume);

  const handleToggle = () => {
    if (isChatOpen) {
      setIsVisible(false);
      setTimeout(() => setIsChatOpen(false), 300);
    } else {
      setIsChatOpen(true);
      setTimeout(() => setIsVisible(true), 50);
    }
  };

  useEffect(() => {
    const isDataProductPage = router.pathname.startsWith('/data-products/');
    const hasValidId = typeof id === 'string' && id.trim() !== '';
    setShowElement(isDataProductPage && hasValidId);
  }, [router.pathname, id]);

  useEffect(() => {
    if (!showElement) return;

    const checkServiceAvailability = async () => {
      try {
        await checkAvailability({
          id: id as string,
          dataType: 'contract',
          suggestion: true,
        }).unwrap();

        setAiModelAvailable(true);
      } catch (error) {
        const apiError = error as {
          status: number;
          data?: { error?: string };
        };

        const errorMessage = apiError.data?.error || '';
        const isServiceDisabled = errorMessage.includes('service is disabled');

        if (apiError.status === 503 && isServiceDisabled) {
          setAiModelAvailable(false);
        } else {
          setShowElement(false);
        }
      }
    };

    checkServiceAvailability();
  }, [showElement, id, checkAvailability]);

  return (
    <>
      <footer
        className={`${inter.className} bg-white py-2 md:py-2 sticky bottom-0 w-full z-0 shadow-md border-t border-gray-100`}
      >
        <div className="container mx-auto max-w-screen-lg px-4">
          <div className="flex items-center justify-between flex-wrap gap-y-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] md:text-xs text-blue-500">
              <Link
                href="/footer/learn-more"
                className="hover:text-blue-600 whitespace-nowrap"
              >
                {t('footer.learnMore')}
              </Link>
              <Link
                href="/footer/privacy"
                className="hover:text-blue-600 whitespace-nowrap"
              >
                {t('footer.privacy')}
              </Link>
              <Link
                href="/footer/terms-of-service"
                className="hover:text-blue-600 whitespace-nowrap"
              >
                {t('footer.termsOfService')}
              </Link>
              <Link
                href="/footer/business-agreement"
                className="hover:text-blue-600 whitespace-nowrap"
              >
                {t('footer.businessAgreement')}
              </Link>
            </div>
            <div className="shrink-0">
              <Image
                src="/speedymesh/speedymesh.png"
                width={120}
                height={120}
                alt="SpeedyMesh"
                className="w-[120px] md:w-[230px] h-auto opacity-90 hover:opacity-100 transition-opacity"
              />
            </div>
          </div>
        </div>
      </footer>
      {showElement &&
        (isOwner() || isEditor() || isConsumer()) &&
        aiModelAvailable && (
          <div className="fixed bottom-4 right-4 flex flex-col items-end z-50">
            {isChatOpen && (
              <div
                className={`mb-3 w-full max-w-sm md:w-[33rem] rounded-lg bg-white shadow-lg border border-gray-200
                transition-all duration-300 ease-in-out transform
                ${isVisible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-8 opacity-0 scale-95'}
                mx-4 md:mx-0 max-h-[70vh] overflow-auto`}
              >
                <DataProductChatUI />
              </div>
            )}
            <button
              onClick={handleToggle}
              className="bg-blue-500 hover:bg-blue-600 text-white rounded-full p-3.5 shadow-xl
              flex items-center justify-center transition-all duration-300 transform
              hover:scale-105 active:scale-95 hover:rotate-3 mr-4 md:mr-0"
            >
              {isChatOpen ? (
                <MdOutlineCloseFullscreen
                  size={22}
                  className="transition-transform duration-300 rotate-180"
                />
              ) : (
                <TbMessageChatbot
                  size={22}
                  className="transition-transform duration-300 hover:rotate-12"
                />
              )}
            </button>
          </div>
        )}
    </>
  );
};

export default Footer;
