import { useEffect, useRef, useState } from 'react';
import Button from '@/common/components/ui/Button';
import i18n from '@/i18n';

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
];

export default function LanguageSwitcher() {
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const current = (i18n.language ?? 'en').slice(0, 2).toLowerCase();
  const currentLang = current.toUpperCase();
  const currentLabel =
    LANGUAGES.find((l) => l.code === current)?.label ?? 'English';

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node))
        setLangOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={langRef} className="relative">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setLangOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={langOpen}
      >
        <span className="text-sm font-medium tracking-wide">{currentLang}</span>
        <span className="hidden text-sm sm:inline">{currentLabel}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform ${langOpen ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Button>
      {langOpen && (
        <div
          role="listbox"
          className="absolute right-0 mt-2 w-48 origin-top-right bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden z-50 py-2"
        >
          {LANGUAGES.map(({ code, label }) => (
            <button
              key={code}
              role="option"
              aria-selected={current === code}
              onClick={() => {
                i18n.changeLanguage(code);
                localStorage.setItem('language', code);
                setLangOpen(false);
              }}
              className={`flex items-center w-full px-4 py-3 text-sm transition-colors hover:bg-gray-50 ${
                current === code ? 'font-medium text-gray-900' : 'text-gray-700'
              }`}
            >
              <span className="mr-3 w-6 h-6 flex items-center justify-center rounded-md bg-gray-100 text-xs font-bold">
                {code.toUpperCase()}
              </span>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
