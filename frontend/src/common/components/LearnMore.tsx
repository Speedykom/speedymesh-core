import React from 'react';
import { useTranslation } from 'react-i18next';

const LearnMore: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="m-4 p-4 bg-gray-200 border border-gray-300 rounded">
      <h2 className="text-xl font-bold text-primary mb-2">
        {' '}
        {t('learnMore.learnMoreText')}
      </h2>
      <p className="text-base text-gray-700">
        Lorem ipsum dolor sit amet, consectetur adipiscing elit...
      </p>
    </div>
  );
};

export default LearnMore;
