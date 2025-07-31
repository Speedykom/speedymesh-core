'use client';

import type React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import Image from 'next/image';
import {
  Download,
  FileText,
  Calendar,
  AlertCircle,
  Loader2,
  CheckCircle,
  Database,
  Share2,
  Clock,
  User,
  Shield,
  ExternalLink,
} from 'lucide-react';
import {
  // useGetDataProductExposuresQuery,
  useGetExposureDetailsQuery,
} from '@/modules/data-product/data-product';

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (
    Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  );
};

const getTimeRemaining = (expiresAt: string) => {
  const now = new Date();
  const expiry = new Date(expiresAt);
  const diff = expiry.getTime() - now.getTime();

  if (diff <= 0) return 'Expired';

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) {
    return `${days} day${days > 1 ? 's' : ''}, ${hours} hour${hours > 1 ? 's' : ''}`;
  }
  if (hours > 0) {
    return `${hours} hour${hours > 1 ? 's' : ''}, ${minutes} minute${minutes > 1 ? 's' : ''}`;
  }
  return `${minutes} minute${minutes > 1 ? 's' : ''}`;
};

const getFormatIcon = (format: string) => {
  const formatLower = format.toLowerCase();
  switch (formatLower) {
    case 'excel':
    case 'xlsx':
    case 'xls':
      return '/images/excel-icon.png';
    case 'csv':
      return '/images/csv-icon.png';
    case 'parquet':
      return '/images/parquet-icon.png';
    default:
      return null;
  }
};

const getFormatDescription = (format: string) => {
  const formatLower = format.toLowerCase();
  switch (formatLower) {
    case 'excel':
    case 'xlsx':
    case 'xls':
      return 'Microsoft Excel format with formulas and formatting';
    case 'csv':
      return 'Comma-separated values, universal compatibility';
    case 'parquet':
      return 'Columnar storage format, optimized for analytics';
    default:
      return `Download as ${format.toUpperCase()} format`;
  }
};

const Card = ({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div
    className={`bg-white rounded-xl shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200 ${className}`}
  >
    {children}
  </div>
);

const CardHeader = ({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={`px-6 py-4 border-b border-gray-100 ${className}`}>
    {children}
  </div>
);

const CardContent = ({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) => <div className={`px-6 py-4 ${className}`}>{children}</div>;

const CardTitle = ({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <h3
    className={`text-base font-semibold leading-tight tracking-tight text-gray-900 ${className}`}
  >
    {children}
  </h3>
);

const Badge = ({
  children,
  variant = 'default',
  className = '',
}: {
  children: React.ReactNode;
  variant?: 'default' | 'destructive' | 'outline' | 'success';
  className?: string;
}) => {
  const baseClasses =
    'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold';
  const variantClasses = {
    default: 'bg-primary/10 text-primary border border-primary/20',
    destructive: 'bg-red-50 text-red-700 border border-red-200',
    outline: 'border border-gray-300 bg-white text-gray-700',
    success: 'bg-green-50 text-green-700 border border-green-200',
  };

  return (
    <span className={`${baseClasses} ${variantClasses[variant]} ${className}`}>
      {children}
    </span>
  );
};

const Button = ({
  children,
  onClick,
  disabled = false,
  variant = 'default',
  size = 'default',
  className = '',
  ...props
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm' | 'lg';
  className?: string;
  [key: string]: any;
}) => {
  const baseClasses =
    'inline-flex items-center justify-center rounded-lg font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none';

  const variantClasses = {
    default: 'bg-primary text-white hover:bg-primary/90 shadow-sm',
    outline:
      'border border-gray-300 bg-white hover:bg-gray-50 text-gray-900 shadow-sm',
    ghost: 'hover:bg-gray-100 text-gray-900',
  };

  const sizeClasses = {
    default: 'px-4 py-2 text-sm',
    sm: 'px-3 py-1.5 text-xs',
    lg: 'px-6 py-3 text-base',
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

export default function SharedDataProductPage() {
  const router = useRouter();
  const { id } = router.query;
  const [downloadingFormat, setDownloadingFormat] = useState<string>('');

  const {
    data: exposureDetails,
    isLoading,
    error,
  } = useGetExposureDetailsQuery(id as string, {
    skip: !id,
  });

  // eslint-disable-next-line no-console
  console.log('Exposure Details:', exposureDetails);

  // const { data: dataProductExposures } = useGetDataProductExposuresQuery(
  //   '9f99c003-51c0-499d-ab42-ce2d6f95e9b9'
  // );

  const handleDownload = async (format: string, url: any) => {
    setDownloadingFormat(format);
    try {
      window.open(url, '_blank');
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
    } finally {
      setTimeout(() => setDownloadingFormat(''), 1000);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 via-white to-primary/10 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center"
        >
          <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-lg text-gray-600 font-medium">
            Loading shared data product...
          </p>
        </motion.div>
      </div>
    );
  }

  if (error || !exposureDetails) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 via-white to-orange-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center max-w-md mx-auto"
        >
          <Card className="p-8">
            <AlertCircle className="h-16 w-16 text-red-500 mx-auto mb-6" />
            <h1 className="text-2xl font-bold text-gray-900 mb-3">
              Access Denied or Link Expired
            </h1>
            <p className="text-gray-600 mb-6 leading-relaxed">
              This shared data product link is either invalid, expired, or no
              longer accessible.
            </p>
            <Button
              onClick={() => router.push('/')}
              size="lg"
              className="w-full"
            >
              Go to Homepage
            </Button>
          </Card>
        </motion.div>
      </div>
    );
  }

  const isExpired =
    exposureDetails?.is_expired ||
    (exposureDetails?.expires_at &&
      new Date(exposureDetails.expires_at) <= new Date()) ||
    false;

  const timeRemaining = exposureDetails?.expires_at
    ? getTimeRemaining(exposureDetails.expires_at)
    : 'Unknown';

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-white to-primary/10">
      <div className="container mx-auto px-4 py-6 max-w-6xl">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          <div className="mb-8">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 lg:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.1 }}
                  className="flex-shrink-0"
                >
                  <Image
                    src="/speedymesh/speedymesh.png"
                    alt="SpeedyMesh"
                    width={180}
                    height={72}
                    className="h-12 w-auto"
                    priority
                  />
                </motion.div>

                <div className="flex items-center gap-3">
                  <Badge
                    variant={isExpired ? 'destructive' : 'success'}
                    className="text-sm font-semibold"
                  >
                    {isExpired ? 'Expired' : 'Active'}
                  </Badge>
                  <div className="inline-flex items-center justify-center w-10 h-10 bg-primary/10 rounded-full">
                    <Share2 className="h-5 w-5 text-primary" />
                  </div>
                </div>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:gap-4 mb-3">
                    <div className="flex-1 min-w-0">
                      <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 leading-tight break-words">
                        {exposureDetails?.data_product_name ||
                          'Unknown Data Product'}
                      </h1>
                      <p className="text-base sm:text-lg text-gray-600 mt-1 break-words">
                        {exposureDetails?.exposure_name || 'Unnamed Exposure'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
                    <div className="flex items-center gap-1">
                      <Clock className="h-4 w-4" />
                      <span>
                        Duration: {exposureDetails?.duration || 'Unknown'}
                      </span>
                    </div>
                    <span className="text-gray-300">•</span>
                    <div className="flex items-center gap-1">
                      <FileText className="h-4 w-4" />
                      <span className="break-all">
                        {exposureDetails?.file_name || 'Unknown file'}
                      </span>
                    </div>
                    {exposureDetails?.file_size && (
                      <>
                        <span className="text-gray-300">•</span>
                        <div className="flex items-center gap-1">
                          <Database className="h-4 w-4" />
                          <span>
                            {formatFileSize(exposureDetails.file_size)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex-shrink-0">
                  <Card className="bg-gradient-to-r from-primary/5 to-primary/10 border-primary/20">
                    <CardContent className="p-4 text-center">
                      <div className="flex items-center justify-center gap-2 mb-2">
                        {isExpired ? (
                          <AlertCircle className="h-5 w-5 text-red-500" />
                        ) : (
                          <Clock className="h-5 w-5 text-primary" />
                        )}
                        <span className="text-sm font-semibold text-gray-900">
                          {isExpired ? 'Expired' : 'Time Remaining'}
                        </span>
                      </div>
                      <div
                        className={`text-lg font-bold ${isExpired ? 'text-red-600' : 'text-primary'}`}
                      >
                        {isExpired ? 'Expired' : timeRemaining}
                      </div>
                      <p className="text-xs text-gray-600 mt-1 break-words">
                        {isExpired
                          ? `Expired on ${
                              exposureDetails?.expires_at
                                ? new Date(
                                    exposureDetails.expires_at
                                  ).toLocaleDateString()
                                : 'Unknown'
                            }`
                          : `Until ${
                              exposureDetails?.expires_at
                                ? new Date(
                                    exposureDetails.expires_at
                                  ).toLocaleDateString()
                                : 'Unknown'
                            }`}
                      </p>
                    </CardContent>
                  </Card>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-6 pt-6 border-t border-gray-100">
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Shield className="h-4 w-4 text-primary" />
                  <span>Secure Data Sharing</span>
                  <span className="text-gray-300">•</span>
                  <span>
                    ID: {exposureDetails?.id?.slice(0, 8) || 'N/A'}...
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-4 text-xs text-gray-600">
                    <div className="flex items-center gap-1">
                      <span>Accessible:</span>
                      <span
                        className={`font-medium ${exposureDetails?.is_accessible ? 'text-green-600' : 'text-red-600'}`}
                      >
                        {exposureDetails?.is_accessible ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span>Active:</span>
                      <span
                        className={`font-medium ${exposureDetails?.is_active ? 'text-green-600' : 'text-red-600'}`}
                      >
                        {exposureDetails?.is_active ? 'Yes' : 'No'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-6 mb-8">
            <Card className="h-full">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Shield className="h-4 w-4 text-primary" />
                  Access Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2">
                  {isExpired ? (
                    <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0" />
                  ) : (
                    <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" />
                  )}
                  <span
                    className={`text-sm font-semibold ${isExpired ? 'text-red-700' : 'text-green-700'}`}
                  >
                    {isExpired ? 'Expired' : 'Active'}
                  </span>
                </div>
                <div className="space-y-2">
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {isExpired
                      ? `Expired on ${
                          exposureDetails?.expires_at
                            ? formatDate(exposureDetails.expires_at)
                            : 'Unknown date'
                        }`
                      : `Expires in ${timeRemaining}`}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    <Clock className="h-3 w-3 flex-shrink-0" />
                    <span className="break-words">
                      Duration: {exposureDetails?.duration || 'Unknown'}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="h-full">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileText className="h-4 w-4 text-primary" />
                  File Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <p
                    className="text-sm font-semibold text-gray-900 break-all leading-tight"
                    title={exposureDetails?.file_name || 'Unknown file'}
                  >
                    {exposureDetails?.file_name || 'Unknown file'}
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-gray-600">
                    <Database className="h-3 w-3 flex-shrink-0" />
                    <span>
                      {exposureDetails?.file_size
                        ? formatFileSize(exposureDetails.file_size)
                        : 'Unknown size'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-xs text-gray-600">
                    <Calendar className="h-3 w-3 flex-shrink-0 mt-0.5" />
                    <span className="leading-tight">
                      Created{' '}
                      {exposureDetails?.created_at
                        ? formatDate(exposureDetails.created_at)
                        : 'Unknown date'}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="h-full md:col-span-2 xl:col-span-1">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <User className="h-4 w-4 text-primary" />
                  Access Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Badge variant="outline" className="text-xs font-mono">
                    ID: {exposureDetails?.id?.slice(0, 8) || 'N/A'}...
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-gray-500">Accessible:</span>
                    <p className="font-medium text-gray-900">
                      {exposureDetails?.is_accessible ? 'Yes' : 'No'}
                    </p>
                  </div>
                  <div>
                    <span className="text-gray-500">Active:</span>
                    <p className="font-medium text-gray-900">
                      {exposureDetails?.is_active ? 'Yes' : 'No'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <CardHeader
              className={`${isExpired ? 'bg-red-50 border-b border-red-200' : 'bg-green-50 border-b border-green-200'}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {isExpired ? (
                    <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <CardTitle
                      className={`${isExpired ? 'text-red-800' : 'text-green-800'} text-lg`}
                    >
                      {isExpired ? 'Link Expired' : 'Ready for Download'}
                    </CardTitle>
                    <p
                      className={`text-sm mt-1 ${
                        isExpired ? 'text-red-600' : 'text-green-600'
                      } break-words leading-relaxed`}
                    >
                      {isExpired
                        ? `Expired on ${
                            exposureDetails?.expires_at
                              ? formatDate(exposureDetails.expires_at)
                              : 'Unknown date'
                          }`
                        : `Available until ${
                            exposureDetails?.expires_at
                              ? formatDate(exposureDetails.expires_at)
                              : 'Unknown date'
                          }`}
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
            </CardHeader>

            <CardContent className="p-6">
              {!isExpired &&
              exposureDetails?.download_urls &&
              Object.keys(exposureDetails.download_urls).length > 0 ? (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-6">
                    Download Options
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {Object.entries(exposureDetails.download_urls).map(
                      ([format, url]) => {
                        const formatIcon = getFormatIcon(format);
                        const formatDescription = getFormatDescription(format);

                        return (
                          <div key={format}>
                            <button
                              onClick={() => handleDownload(format, url)}
                              disabled={downloadingFormat === format}
                              className="w-full p-5 flex flex-col items-center gap-4 border-2 border-gray-200 rounded-xl bg-white hover:bg-primary/5 hover:border-primary/30 transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none group"
                            >
                              <div className="flex items-center justify-between w-full">
                                <div className="flex items-center gap-3">
                                  {formatIcon ? (
                                    <div className="w-8 h-8 flex-shrink-0">
                                      <Image
                                        src={formatIcon || '/placeholder.svg'}
                                        alt={`${format} icon`}
                                        width={32}
                                        height={32}
                                        className="w-full h-full object-contain"
                                      />
                                    </div>
                                  ) : (
                                    <FileText className="h-8 w-8 text-gray-400 group-hover:text-primary" />
                                  )}
                                  <span className="font-semibold uppercase text-sm text-gray-900 group-hover:text-primary">
                                    {format}
                                  </span>
                                </div>
                                {downloadingFormat === format ? (
                                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                ) : (
                                  <Download className="h-5 w-5 text-gray-400 group-hover:text-primary" />
                                )}
                              </div>

                              <p className="text-xs text-gray-600 text-center leading-relaxed">
                                {formatDescription}
                              </p>
                            </button>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-12">
                  <AlertCircle className="h-16 w-16 text-red-400 mx-auto mb-6" />
                  <h3 className="text-xl font-semibold text-red-700 mb-3">
                    Download Link Expired
                  </h3>
                  <p className="text-red-600 max-w-md mx-auto leading-relaxed">
                    This shared link has expired and is no longer available for
                    download. Please request a new link from the data product
                    owner.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="mt-8">
            <Card className="bg-gray-50/50 border-gray-200">
              <CardContent className="p-6 text-center">
                <div className="flex items-center justify-center gap-2 mb-3">
                  <Shield className="h-4 w-4 text-primary" />
                  <span className="text-sm font-semibold text-gray-900">
                    Secure Data Sharing
                  </span>
                </div>
                <p className="text-sm text-gray-600 max-w-3xl mx-auto leading-relaxed">
                  This is a secure, time-limited link powered by SpeedyMesh to
                  access shared data. Links automatically expire after the
                  specified duration for security. All downloads are tracked and
                  monitored for compliance.
                </p>
              </CardContent>
            </Card>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
