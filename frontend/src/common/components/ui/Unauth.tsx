import { Lock, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/router';

export const Unauthorized = () => {
  const router = useRouter();

  const handleGoBack = () => {
    router.back();
  };

  return (
    <div className="w-full min-h-screen flex items-center justify-center p-4">
      <div className="text-center w-full max-w-md">
        <div className="w-16 h-16 sm:w-20 sm:h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6 sm:mb-8">
          <Lock className="w-8 h-8 sm:w-10 sm:h-10 text-red-600" />
        </div>

        <h1 className="text-4xl sm:text-6xl font-bold text-gray-900 mb-4">
          401
        </h1>

        <h2 className="text-xl sm:text-2xl font-semibold text-gray-800 mb-4 px-2">
          Unauthorized Access
        </h2>

        <p className="text-gray-600 mb-6 sm:mb-8 leading-relaxed text-sm sm:text-base px-2">
          You don't have permission to access this resource. Please contact your
          administrator if you believe this is an error.
        </p>

        <button
          onClick={handleGoBack}
          className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-colors duration-200"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Go Back
        </button>
      </div>
    </div>
  );
};
