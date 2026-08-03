import { useEffect, useRef, useState } from 'react';
import { Globe } from 'lucide-react';
import i18n from '@/i18n';

export default function LanguageSwitcher() {
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const currentLang = (i18n.language ?? 'en').toUpperCase().slice(0, 2);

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
      <button
        onClick={() => setLangOpen((v) => !v)}
        className="flex items-center gap-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-700 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-gray-100"
      >
        <Globe size={14} />
        <span>{currentLang}</span>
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
      </button>
      {langOpen && (
        <div className="absolute right-0 mt-1 w-36 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden z-50">
          {[
            { code: 'en', label: 'English' },
            { code: 'fr', label: 'Français' },
          ].map(({ code, label }) => (
            <button
              key={code}
              onClick={() => {
                i18n.changeLanguage(code);
                localStorage.setItem('language', code);
                setLangOpen(false);
              }}
              className={`w-full text-left px-4 py-2.5 text-[13px] transition-colors ${
                i18n.language === code
                  ? 'bg-[#5ca69e]/10 text-[#5ca69e] font-semibold'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
