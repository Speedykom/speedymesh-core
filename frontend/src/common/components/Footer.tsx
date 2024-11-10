import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';
import ChatUI from './ChatUI';
import { useRouter } from 'next/router';

const Footer: React.FC = () => {
  const { t } = useTranslation();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const router = useRouter();
  const { id } = router.query;
  const [showElement, setShowElement] = useState(false);

  // Toggle the visibility of the ChatUI
  const toggleChatUI = () => {
    setIsChatOpen((prevState) => !prevState);
  };

  useEffect(() => {
    // Check if the route matches the desired pattern
    if (router.pathname.startsWith('/data-products/') && id) {
      // eslint-disable-next-line no-console
      console.log('Show element');
      setShowElement(true);
    } else {
      setShowElement(false);
    }
  }, [router.pathname, id]);

  return (
    <footer className="bg-white py-4 fixed bottom-0 w-full z-10">
      {' '}
      {/* Footer z-index */}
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
      <div>
        {showElement && (
          <button
            onClick={toggleChatUI}
            className="fixed bottom-4 right-4 bg-primary text-white p-2 rounded-full shadow-lg z-20"
          >
            {isChatOpen ? 'Close Chat' : 'Chat with Us'}
          </button>
        )}
        <p>Other content in the component</p>
      </div>
      {isChatOpen && (
        <div className="fixed bottom-16 right-4 w-96 bg-white shadow-lg rounded-lg border border-gray-300 z-50">
          {' '}
          {/* Higher z-index for ChatUI */}
          <ChatUI />
        </div>
      )}
    </footer>
  );
};

export default Footer;
