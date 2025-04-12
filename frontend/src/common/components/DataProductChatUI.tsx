import React, { useState, useEffect, useRef } from 'react';
import { useAnalyzeDataProductMutation } from '@/modules/data-product/data-product';
import { useRouter } from 'next/router';
import { MdPersonSearch } from 'react-icons/md';
import { TypeAnimation } from 'react-type-animation';
import { fira } from '@/lib/typography';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';

interface Message {
  id: string;
  content: string;
  sender: 'user' | 'assistant';
  isTyping?: boolean;
  imageData?: string;
  label?: string;
}
interface DataProductChatUIProps {
  onServiceUnavailable?: () => void;
}

const TypingIndicator = () => (
  <div className="flex space-x-1">
    <div className="w-1.5 h-1.5 bg-blue-400/70 rounded-full animate-bounce"></div>
    <div
      className="w-1.5 h-1.5 bg-blue-400/70 rounded-full animate-bounce"
      style={{ animationDelay: '0.2s' }}
    ></div>
    <div
      className="w-1.5 h-1.5 bg-blue-400/70 rounded-full animate-bounce"
      style={{ animationDelay: '0.4s' }}
    ></div>
  </div>
);

const MessageBubble: React.FC<{ message: Message }> = ({ message }) => (
  <div
    className={`flex w-full mb-3 ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}
  >
    <div
      className={`flex items-start ${message.sender === 'user' ? 'ml-auto' : 'mr-auto'} max-w-full`}
    >
      {message.sender === 'assistant' && (
        <div className="min-w-[32px] w-[32px] h-8 rounded-full bg-blue-100 flex items-center justify-center mr-2">
          <span className="text-xs text-blue-500">AI</span>
        </div>
      )}
      <div
        className={`rounded-2xl px-4 py-2 text-sm ${
          message.sender === 'user'
            ? 'bg-blue-500 text-white shadow-sm'
            : 'bg-white text-gray-800 shadow-sm border border-gray-100'
        } ${message.sender === 'assistant' ? 'max-w-[calc(100%-40px)]' : ''}`}
      >
        {message.isTyping ? (
          <TypingIndicator />
        ) : (
          <div className="flex flex-col w-full">
            {message.sender === 'assistant' ? (
              <>
                {message.content && (
                  <TypeAnimation
                    sequence={[message.content]}
                    speed={85}
                    cursor={false}
                  />
                )}

                {message.imageData && (
                  <div
                    className={`${message.content ? 'mt-3' : 'mt-0'} mb-3 w-full`}
                  >
                    <div className="relative w-full overflow-hidden rounded-lg">
                      <Image
                        src={`data:image/jpeg;base64,${message.imageData}`}
                        alt="Response image"
                        width={370}
                        height={370}
                        style={{ objectFit: 'contain' }}
                        className="border border-gray-200"
                      />
                    </div>

                    {message.label && (
                      <div className="mt-3">
                        <TypeAnimation
                          sequence={[message.label]}
                          speed={85}
                          cursor={false}
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              message.content
            )}
          </div>
        )}
      </div>
      {message.sender === 'user' && (
        <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center ml-2">
          <span className="text-xs text-gray-500">
            <MdPersonSearch size={23} />
          </span>
        </div>
      )}
    </div>
  </div>
);

const ChatInput: React.FC<{
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
  disabled?: boolean;
}> = ({ value, onChange, onSubmit, disabled }) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = '40px';
      const scrollHeight = Math.min(textareaRef.current.scrollHeight, 100);
      textareaRef.current.style.height = `${scrollHeight}px`;
    }
  }, [value]);

  return (
    <form onSubmit={onSubmit} className="p-3 bg-white border-t border-gray-100">
      <div className="flex items-end space-x-2 max-w-3xl mx-auto">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={onChange}
          placeholder="Type a message..."
          rows={2}
          maxLength={100}
          disabled={disabled}
          className="flex-1 px-3 py-2 text-sm bg-gray-50 rounded-xl border border-gray-200 focus:outline-none focus:border-blue-300 focus:ring-1 focus:ring-blue-300 transition-colors resize-none overflow-hidden break-words disabled:opacity-50"
          style={{ maxHeight: '100px', width: '100%' }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSubmit(e);
            }
          }}
        />
        <button
          type="submit"
          disabled={disabled}
          className="p-2 rounded-xl bg-blue-500 text-white hover:bg-blue-600 transition-colors disabled:opacity-50"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
            />
          </svg>
        </button>
      </div>
    </form>
  );
};

const SuggestionSkeleton = () => (
  <div className="flex flex-col items-center space-y-3 w-full max-w-md mx-auto my-8 animate-pulse">
    {[1, 2, 3].map((i) => (
      <div
        key={i}
        className="h-12 bg-gray-200 rounded-xl w-3/4 transform transition-all duration-300"
        style={{ animationDelay: `${i * 150}ms` }}
      />
    ))}
  </div>
);

const SuggestionButton: React.FC<{
  children: React.ReactNode;
  onClick: () => void;
  delay: number;
  disabled?: boolean;
}> = ({ children, onClick, delay, disabled }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className="px-6 py-3 bg-white/80 backdrop-blur-sm border border-gray-200 rounded-xl shadow-sm
             hover:bg-blue-50 hover:border-blue-200 transition-all duration-300 w-3/4 text-gray-700
             disabled:opacity-50 disabled:cursor-not-allowed"
    style={{
      transform: 'translateY(0)',
      animationDelay: `${delay}ms`,
      animation: `fadeIn 0.6s ease-out ${delay}ms forwards`,
    }}
  >
    {children}
  </button>
);

const ChatSuggestions: React.FC<{
  onSuggestionClick: (suggestion: string) => void;
  id: string | undefined;
  disabled?: boolean;
  onServiceUnavailable?: () => void;
}> = ({ onSuggestionClick, id, disabled, onServiceUnavailable }) => {
  const [loading, setLoading] = useState(true);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [queryModelAssistant] = useAnalyzeDataProductMutation();

  useEffect(() => {
    if (!id) return;

    let isSubscribed = true;

    const fetchSuggestions = async () => {
      setLoading(true);
      setError(null);

      try {
        const result = await queryModelAssistant({
          id,
          dataType: 'contract',
          suggestion: true,
        }).unwrap();

        if (isSubscribed) {
          setSuggestions(
            result.suggestions.filter(
              (suggestion: string) => suggestion.trim() !== ''
            )
          );
        }
      } catch (err) {
        if (isSubscribed) {
          if ((err as any)?.status === 503) {
            setError('service_unavailable');
          } else {
            setError('The Data Product may be empty or unavailable.');
          }
        }
      } finally {
        if (isSubscribed) {
          setLoading(false);
        }
      }
    };

    fetchSuggestions();

    return () => {
      isSubscribed = false;
    };
  }, [id, onServiceUnavailable]);

  if (loading) {
    return <SuggestionSkeleton />;
  }

  if (error) {
    if (error === 'service_unavailable') return null;
    return (
      <div className="text-center text-red-500">
        {error}
        <button
          onClick={() => setLoading(true)}
          className="block mx-auto mt-2 text-blue-500 hover:text-blue-600"
        >
          retry
        </button>
      </div>
    );
  }

  return (
    <div className="w-full">
      <style>
        {`
          @keyframes fadeIn {
            from {
              opacity: 0;
              transform: translateY(10px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
        `}
      </style>
      <div className="flex flex-col items-center space-y-3 my-8">
        {suggestions.map((suggestion, index) => (
          <SuggestionButton
            key={index}
            onClick={() => onSuggestionClick(suggestion)}
            delay={index * 150}
            disabled={disabled}
          >
            {suggestion}
          </SuggestionButton>
        ))}
      </div>
    </div>
  );
};

interface DataProductChatUIProps {
  onServiceUnavailable?: () => void;
}

const DataProductChatUI = ({
  onServiceUnavailable,
}: DataProductChatUIProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = router.query;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [queryModelAssistant] = useAnalyzeDataProductMutation();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userMessage = inputValue.trim();
    if (!userMessage || !id || isLoading) return;

    setIsLoading(true);
    setInputValue('');

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        content: userMessage,
        sender: 'user',
      },
    ]);

    const typingMessageId = Date.now().toString() + '-typing';
    setMessages((prev) => [
      ...prev,
      {
        id: typingMessageId,
        content: '',
        sender: 'assistant',
        isTyping: true,
      },
    ]);

    try {
      const result = await queryModelAssistant({
        id: id,
        question: userMessage,
        dataType: 'contract',
      }).unwrap();

      const label = result.label || '';
      const imageData = result.image || null;

      setMessages((prev) =>
        prev
          .filter((msg) => msg.id !== typingMessageId)
          .concat({
            id: Date.now().toString(),
            content: result.answer ? result.answer : '',
            sender: 'assistant',
            label: label,
            imageData: imageData,
          })
      );
    } catch (error) {
      if ((error as any)?.status === 503) {
        onServiceUnavailable?.();
      } else {
        setMessages((prev) =>
          prev
            .filter((msg) => msg.id !== typingMessageId)
            .concat({
              id: Date.now().toString(),
              content:
                'Unable to retrieve the answer, The Data Product may be empty or unavailable.',
              sender: 'assistant',
            })
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    setInputValue(suggestion);
    const syntheticEvent = new Event('submit', {
      bubbles: true,
      cancelable: true,
    }) as unknown as React.FormEvent;
    handleSubmit(syntheticEvent);
  };

  return (
    <div className={`flex flex-col h-[30rem] bg-white ${fira.className}`}>
      <div className="bg-gradient-to-r from-white to-blue-50 border-b border-gray-100 p-4 shadow-sm">
        <div className="flex flex-row items-center justify-between max-w-3xl mx-auto">
          <div className="flex items-center space-x-2">
            <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-blue-400">
              DOHP: {t('chatbot.title')}
            </h1>
            <span className="inline-block w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
          </div>
          <div></div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 max-w-3xl mx-auto w-full bg-gradient-to-b from-blue-50/30 to-blue-100/20">
        {messages.length === 0 ? (
          <ChatSuggestions
            onSuggestionClick={handleSuggestionClick}
            id={id as string}
            disabled={isLoading}
            onServiceUnavailable={onServiceUnavailable}
          />
        ) : (
          <>
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>
      <ChatInput
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onSubmit={handleSubmit}
        disabled={isLoading}
      />
    </div>
  );
};

export default DataProductChatUI;
