import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  dateLocale,
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatTime,
} from '@/common/utils/datetime';

/**
 * The date helpers, already set to the language the person chose. Using the
 * hook (not the plain helpers) makes a component write its dates again when
 * the language changes.
 */
export function useDateFormat() {
  const { i18n } = useTranslation();
  const language = i18n.language;

  const date = useCallback(
    (value?: string | number | Date | null) => formatDate(value, language),
    [language]
  );
  const dateTime = useCallback(
    (value?: string | number | Date | null) => formatDateTime(value, language),
    [language]
  );
  const time = useCallback(
    (value?: string | number | Date | null) => formatTime(value, language),
    [language]
  );
  const relative = useCallback(
    (iso: string) => formatRelativeTime(iso, language),
    [language]
  );

  return useMemo(
    () => ({
      locale: dateLocale(language),
      formatDate: date,
      formatDateTime: dateTime,
      formatTime: time,
      formatRelativeTime: relative,
    }),
    [language, date, dateTime, time, relative]
  );
}
