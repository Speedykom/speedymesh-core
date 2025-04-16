import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { MdOutlineCloseFullscreen } from 'react-icons/md';
import { TbMessageChatbot } from 'react-icons/tb';
import DataProductChatUI from './DataProductChatUI';
import { useAnalyzeDataProductMutation } from '@/modules/data-product/data-product';
import { useGetUserRolesQuery } from '@modules/user/user';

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
  const { data: userRoles } = useGetUserRolesQuery();
  const isOwner = () => userRoles?.roles?.includes(`${productId}_owner`);
  const isConsumer = () => userRoles?.roles?.includes(`${productId}_consumer`);
  const isEditor = () => userRoles?.roles?.includes(`${productId}_editor`);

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
      <footer className="bg-white py-4 sticky bottom-0 w-full z-40">
        <div className="container mx-auto max-w-screen-lg">
          <div className="px-4 flex flex-col md:flex-row items-center justify-between text-gray-600">
            <div className="mb-4 md:mb-0 flex flex-col md:flex-row space-y-2 md:space-y-0 md:space-x-4">
              <ul className="mb-4 md:mb-0 flex space-x-4">
                <li>
                  <Link
                    href="/footer/learn-more"
                    className="text-primary text-xs"
                  >
                    {t('footer.learnMore')}
                  </Link>
                </li>
                <li>
                  <Link href="/footer/privacy" className="text-primary text-xs">
                    {t('footer.privacy')}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/footer/terms-of-service"
                    className="text-primary text-xs"
                  >
                    {t('footer.termsOfService')}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/footer/business-agreement"
                    className="text-primary text-xs"
                  >
                    {t('footer.businessAgreement')}
                  </Link>
                </li>
              </ul>
            </div>
            <Image src={'/speedymesh/speedymesh.png'} width={230} height={230} alt="SpeedyMesh" />
          </div>
        </div>
      </footer>
      {showElement && (isOwner() || isEditor() || isConsumer()) && aiModelAvailable && (
        <div className="fixed bottom-4 right-4 flex flex-col items-end z-50">
          {isChatOpen && (
            <div
              className={`mb-4 w-[33rem] rounded-sm bg-white shadow-md border border-gray-300
              transition-all duration-300 ease-in-out transform
              ${isVisible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-8 opacity-0 scale-95'}`}
            >
              <DataProductChatUI />
            </div>
          )}
          <button
            onClick={handleToggle}
            className="bg-primary hover:bg-primary/90 text-white rounded-full p-4 shadow-lg
              flex items-center justify-center transition-all duration-300 transform
              hover:scale-105 active:scale-95 hover:rotate-3"
          >
            {isChatOpen ? (
              <MdOutlineCloseFullscreen
                size={24}
                className="transition-transform duration-300 rotate-180"
              />
            ) : (
              <TbMessageChatbot
                size={24}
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
