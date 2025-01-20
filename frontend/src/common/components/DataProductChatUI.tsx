import React, { useState, useEffect, useRef } from 'react';
import { useAnalyzeDataProductMutation } from '@/modules/data-product/data-product';
import { useRouter } from 'next/router';
import { MdPersonSearch } from 'react-icons/md';
import { TypeAnimation } from 'react-type-animation';
import { Badge } from '@tremor/react';
import { FiDatabase, FiFileText } from 'react-icons/fi';

interface Message {
  id: string;
  content: string;
  sender: 'user' | 'assistant';
  isTyping?: boolean;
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
      className={`flex items-start ${message.sender === 'user' ? 'ml-auto' : 'mr-auto'}`}
    >
      {message.sender === 'assistant' && (
        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center mr-2">
          <span className="text-xs text-blue-500">AI</span>
        </div>
      )}
      <div
        className={`rounded-2xl px-4 py-2 text-sm ${
          message.sender === 'user'
            ? 'bg-blue-500 text-white shadow-sm'
            : 'bg-white text-gray-800 shadow-sm border border-gray-100'
        }`}
      >
        {message.isTyping ? (
          <TypingIndicator />
        ) : message.sender === 'assistant' ? (
          <TypeAnimation
            sequence={[message.content]}
            speed={85}
            cursor={false}
          />
        ) : (
          message.content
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
}> = ({ value, onChange, onSubmit }) => {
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
          className="flex-1 px-3 py-2 text-sm bg-gray-50 rounded-xl border border-gray-200 focus:outline-none focus:border-blue-300 focus:ring-1 focus:ring-blue-300 transition-colors resize-none overflow-hidden break-words"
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
          className="p-2 rounded-xl bg-blue-500 text-white hover:bg-blue-600 transition-colors"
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

const InitialPrompt: React.FC<{
  onSelect: (option: 'product' | 'contract') => void;
}> = ({ onSelect }) => (
  <div className="flex flex-col items-center justify-center space-y-6 h-[24rem]">
    <div className="flex flex-col items-start">
      <h2 className="text-base text-start my-1 text-gray-700">
        Select the <i>data solution</i> you want to chat with
      </h2>
      <div className="flex space-x-2">
        <button
          onClick={() => onSelect('product')}
          className="px-4 py-2 text-base rounded-sm font-medium bg-blue-600 text-white shadow-lg hover:bg-blue-700 focus:outline-none transition-all transform hover:scale-95 duration-300 ease-in-out"
        >
          Data Product
        </button>
        <button
          onClick={() => onSelect('contract')}
          className="px-4 py-2 text-base rounded-sm font-medium bg-blue-600 text-white shadow-lg hover:bg-blue-700 focus:outline-none transition-all transform hover:scale-95 duration-300 ease-in-out"
        >
          Data Contract
        </button>
      </div>
    </div>
  </div>
);

const DataProductChatUI = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [showPrompt, setShowPrompt] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [dataType, setDataType] = useState<string>('product');
  const router = useRouter();
  const { id } = router.query;

  const [queryModelAssistant] = useAnalyzeDataProductMutation();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handlePromptClick = async (option: 'product' | 'contract') => {
    setShowPrompt(false);
    setDataType(option);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userMessage = inputValue.trim();
    if (!userMessage) return;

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
        id,
        question: userMessage,
        dataType: dataType as 'product' | 'contract',
      }).unwrap();
      const answer = result.answer || 'No answer found.';

      setMessages((prev) =>
        prev
          .filter((msg) => msg.id !== typingMessageId)
          .concat({
            id: Date.now().toString(),
            content: answer,
            sender: 'assistant',
          })
      );
    } catch (error) {
      setMessages((prev) =>
        prev
          .filter((msg) => msg.id !== typingMessageId)
          .concat({
            id: Date.now().toString(),
            content: 'Error retrieving answer.',
            sender: 'assistant',
          })
      );
    }
  };

  return (
    <div className="flex flex-col h-[30rem] bg-white">
      <div className="bg-gradient-to-r from-white to-blue-50 border-b border-gray-100 p-4 shadow-sm">
        <div className="flex flex-row items-center justify-between max-w-3xl mx-auto">
          <div className="flex items-center space-x-2">
            <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-blue-400">
              Chat Assistant
            </h1>
            <span className="inline-block w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
          </div>
          <div>
            {!showPrompt &&
              (dataType === 'product' ? (
                <Badge
                  onClick={() => setDataType('contract')}
                  className="cursor-pointer m-1 transition-all duration-300 ease-in-out 
                        transform hover:scale-105 hover:shadow-md active:scale-95 
                        hover:bg-blue-50 hover:text-blue-600 
                        motion-safe:hover:-translate-y-0.5"
                  icon={FiDatabase}
                >
                  Change to Data Contract
                </Badge>
              ) : (
                <Badge
                  onClick={() => setDataType('product')}
                  className="cursor-pointer m-1 transition-all duration-300 ease-in-out 
                        transform hover:scale-105 hover:shadow-md active:scale-95 
                        hover:bg-blue-50 hover:text-blue-600 
                        motion-safe:hover:-translate-y-0.5"
                  icon={FiFileText}
                >
                  Change to Data Product
                </Badge>
              ))}
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 max-w-3xl mx-auto w-full bg-gradient-to-b from-blue-50/30 to-blue-100/20">
        {showPrompt ? (
          <InitialPrompt onSelect={handlePromptClick} />
        ) : (
          <>
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {!showPrompt && (
        <ChatInput
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onSubmit={handleSubmit}
        />
      )}
    </div>
  );
};

export default DataProductChatUI;
