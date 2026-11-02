import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, X, Bell } from 'lucide-react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import {
  useMarkReadMutation,
  useMarkAllReadMutation,
  useClearMutation,
} from '../../redux/notificationsApi';
import { getNotificationTargetHref } from '../../constants/notificationTargets';
import { errorMetadata, logger } from '@/common/utils/logger';
import {
  notificationMessage,
  notificationTitle,
} from '@/common/utils/notificationText';
import Button from '@/common/components/ui/Button';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  created_at: string;
  metadata?: Record<string, any> | null;
}

interface NotificationPopupProps {
  isOpen: boolean;
  notifications: Notification[];
}

const NotificationPopup: React.FC<NotificationPopupProps> = ({
  isOpen,
  notifications,
}) => {
  const { t, i18n } = useTranslation();
  const { formatDate: formatShortDate } = useDateFormat();
  const router = useRouter();
  const [markRead] = useMarkReadMutation();
  const [markAllRead] = useMarkAllReadMutation();
  const [clear] = useClearMutation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const handleMarkAllRead = async () => {
    try {
      await markAllRead({}).unwrap();
    } catch (error) {
      logger.error('Notification mark-all-read failed', errorMetadata(error));
    }
  };

  const handleMarkAsRead = async (id: string) => {
    try {
      await markRead(id).unwrap();
    } catch (error) {
      logger.error('Notification mark-read failed', errorMetadata(error));
    }
  };

  const handleClear = async (id: string) => {
    try {
      await clear(id).unwrap();
    } catch (error) {
      logger.error('Notification clear failed', errorMetadata(error));
    }
  };

  const handleNotificationClick = async (notification: Notification) => {
    const href = getNotificationTargetHref(notification.metadata);
    if (!href) {
      return;
    }

    if (!notification.read) {
      try {
        await markRead(notification.id).unwrap();
      } catch (error) {
        logger.error('Notification mark-read failed', errorMetadata(error));
      }
    }

    router.push(href);
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (days === 0) {
      return t('notifications.today');
    } else if (days === 1) {
      return t('notifications.yesterday');
    } else if (days < 7) {
      return t('notifications.daysAgo', { count: days });
    } else {
      return formatShortDate(dateString);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  // The title and the message are written from the labels the server sends
  // (or recognised, for older notifications) in the language chosen now.
  const translate = t as unknown as (
    key: string,
    options?: Record<string, unknown>
  ) => string;
  const getTranslatedTitle = (n: Notification): string =>
    notificationTitle(n, translate);
  const getTranslatedMessage = (n: Notification): string =>
    notificationMessage(n, translate, i18n.language);

  const isLong = (text: string) => text.length > 180;

  const toggleExpand = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const stopInteractiveClick = (
    event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>
  ) => {
    event.stopPropagation();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 md:hidden"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -20 }}
            transition={{ type: 'spring', duration: 0.3 }}
            className="absolute right-0 mt-2 w-full max-w-sm md:w-96 bg-white/95 backdrop-blur-xl border border-gray-200/50 rounded-2xl shadow-2xl z-50 overflow-hidden"
          >
            <div className="p-4 md:p-6 border-b border-gray-100/80 bg-gradient-to-r from-primary/5 to-transparent">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="p-2 bg-primary/10 rounded-xl shrink-0">
                    <Bell className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold text-gray-900">
                      {t('notifications.title')}
                    </h3>
                    {unreadCount > 0 && (
                      <p className="text-sm text-gray-500">
                        {t('notifications.unread', { count: unreadCount })}
                      </p>
                    )}
                  </div>
                </div>

                {notifications.length > 0 && unreadCount > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="shrink-0 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 rounded-lg transition-all duration-200"
                    onClick={handleMarkAllRead}
                  >
                    {t('notifications.markAllRead')}
                  </motion.button>
                )}
              </div>
            </div>

            <div className="max-h-80 md:max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-8 text-center"
                >
                  <div className="w-16 h-16 mx-auto mb-4 bg-gray-100 rounded-full flex items-center justify-center">
                    <Bell className="w-8 h-8 text-gray-400" />
                  </div>
                  <p className="text-gray-500 font-medium">
                    {t('notifications.noNotifications')}
                  </p>
                  <p className="text-sm text-gray-400 mt-1">
                    {t('notifications.allCaughtUp')}
                  </p>
                </motion.div>
              ) : (
                <div className="divide-y divide-gray-100/50">
                  {notifications.map((notification, index) => {
                    const targetHref = getNotificationTargetHref(
                      notification.metadata
                    );
                    return (
                      <motion.div
                        key={notification.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.05 }}
                        role={targetHref ? 'button' : undefined}
                        tabIndex={targetHref ? 0 : undefined}
                        onClick={() => handleNotificationClick(notification)}
                        onKeyDown={(event) => {
                          if (
                            targetHref &&
                            (event.key === 'Enter' || event.key === ' ')
                          ) {
                            event.preventDefault();
                            handleNotificationClick(notification);
                          }
                        }}
                        className={`group relative p-4 md:p-5 hover:bg-gray-50/50 transition-all duration-200 ${
                          targetHref ? 'cursor-pointer' : ''
                        } ${
                          !notification.read
                            ? 'bg-primary/5 border-l-4 border-primary'
                            : ''
                        }`}
                      >
                        <div className="flex gap-3">
                          {!notification.read && (
                            <div className="w-2 h-2 bg-primary rounded-full mt-2 flex-shrink-0" />
                          )}

                          <div className="flex-1 min-w-0">
                            <h4 className="font-semibold text-gray-900 truncate pr-2">
                              {getTranslatedTitle(notification)}
                            </h4>
                            {(() => {
                              const msg = getTranslatedMessage(notification);
                              const expandedState = !!expanded[notification.id];
                              const long = isLong(msg);
                              return (
                                <div className="mt-1">
                                  <p
                                    className={`text-sm text-gray-700 whitespace-pre-wrap ${
                                      expandedState
                                        ? ''
                                        : long
                                          ? 'line-clamp-2'
                                          : ''
                                    }`}
                                  >
                                    {msg}
                                  </p>
                                  {long && (
                                    <Button
                                      variant="link"
                                      size="sm"
                                      className="mt-1"
                                      onClick={(event) => {
                                        stopInteractiveClick(event);
                                        toggleExpand(notification.id);
                                      }}
                                    >
                                      {expandedState
                                        ? t(
                                            'notifications.showLess',
                                            'Show less'
                                          )
                                        : t(
                                            'notifications.showMore',
                                            'Show more'
                                          )}
                                    </Button>
                                  )}
                                </div>
                              );
                            })()}
                            <span className="text-xs text-gray-400 mt-2 block">
                              {formatDate(notification.created_at)}
                            </span>
                          </div>

                          <div className="flex items-start gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                            {!notification.read && (
                              <motion.button
                                whileHover={{ scale: 1.1 }}
                                whileTap={{ scale: 0.9 }}
                                className="p-1.5 text-gray-400 hover:text-primary hover:bg-primary/10 rounded-lg transition-all duration-200"
                                onClick={(event) => {
                                  stopInteractiveClick(event);
                                  handleMarkAsRead(notification.id);
                                }}
                                title={t('notifications.markAsRead')}
                              >
                                <Eye className="w-4 h-4" />
                              </motion.button>
                            )}

                            <motion.button
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all duration-200"
                              onClick={(event) => {
                                stopInteractiveClick(event);
                                handleClear(notification.id);
                              }}
                              title={t('notifications.removeNotification')}
                            >
                              <X className="w-4 h-4" />
                            </motion.button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
            {notifications.length > 0 && (
              <div className="p-3 bg-gray-50/50 border-t border-gray-100/50">
                <p className="text-xs text-gray-500 text-center">
                  {t('notifications.showing', { count: notifications.length })}
                </p>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default NotificationPopup;
