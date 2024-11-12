import { useAnalyzeDataProductMutation } from '@/modules/data-product/data-product';
import { useRouter } from 'next/router';
import { useState } from 'react';

const ChatUI = () => {
  const [question, setQuestion] = useState('');
  const router = useRouter();
  const { id } = router.query;
  const [chatHistory, setChatHistory] = useState([
    {
      role: 'bot',
      message: 'What do you want to know about this data product?',
    },
  ]);
  const [queryModelAssistant, { isLoading }] = useAnalyzeDataProductMutation();

  const handleSubmit = async (event: any) => {
    event.preventDefault();
    if (!question) return;

    setChatHistory((prev) => [...prev, { role: 'user', message: question }]);
    setQuestion('');

    try {
      const result = await queryModelAssistant({ id, question }).unwrap();
      const answer = result.answer || 'No answer found.';

      setChatHistory((prev) => [...prev, { role: 'bot', message: answer }]);
    } catch (error) {
      setChatHistory((prev) => [
        ...prev,
        { role: 'bot', message: 'Error retrieving answer.' },
      ]);
    }
  };

  return (
    <div style={styles.chatContainer}>
      <div style={styles.chatArea as React.CSSProperties}>
        {chatHistory.map((entry, index) => (
          <div
            key={index}
            style={
              {
                ...styles.chatBubble,
                ...(entry.role === 'user'
                  ? styles.userBubble
                  : styles.botBubble),
              } as React.CSSProperties
            }
          >
            {entry.message}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} style={styles.inputArea}>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What do you want to know about a specific data product?"
          style={styles.inputField}
          disabled={isLoading}
        />
        <button type="submit" style={styles.submitButton} disabled={isLoading}>
          {isLoading ? 'Loading...' : 'Send'}
        </button>
      </form>
    </div>
  );
};

// Inline styles for the chat UI
const styles = {
  chatContainer: {
    display: 'flex',
    flexDirection: 'column' as 'column',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: '700px',
    height: '80vh',
    border: '1px solid #ccc',
    borderRadius: '8px',
    overflow: 'hidden',
    boxShadow: '0 4px 8px rgba(0, 0, 0, 0.1)',
  },
  chatArea: {
    flex: 1,
    padding: '16px',
    overflowY: 'auto',
    backgroundColor: '#f4f6f8',
  },
  chatBubble: {
    padding: '10px 14px',
    borderRadius: '16px',
    marginBottom: '10px',
    maxWidth: '85%',
    fontSize: '14px',
    lineHeight: '1.4',
  },
  userBubble: {
    backgroundColor: '#007bff',
    color: '#fff',
    alignSelf: 'flex-end',
    textAlign: 'right',
  },
  botBubble: {
    backgroundColor: '#e5e5ea',
    color: '#000',
    alignSelf: 'flex-start',
    textAlign: 'left',
  },
  inputArea: {
    display: 'flex',
    padding: '12px',
    borderTop: '1px solid #ddd',
    backgroundColor: '#fff',
  },
  inputField: {
    flex: 1,
    padding: '10px',
    fontSize: '16px',
    border: '1px solid #ddd',
    borderRadius: '8px',
    marginRight: '8px',
    outline: 'none',
  },
  submitButton: {
    padding: '10px 16px',
    fontSize: '16px',
    backgroundColor: '#007bff',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
  },
};

export default ChatUI;
