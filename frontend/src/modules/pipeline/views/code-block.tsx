import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import oneLight from 'react-syntax-highlighter/dist/esm/styles/prism/one-light';

SyntaxHighlighter.registerLanguage('markup', markup);

export default function CodeBlock({ code }: { code: string }) {
  return (
    <SyntaxHighlighter
      language="markup"
      style={oneLight}
      showLineNumbers
      wrapLongLines={false}
      customStyle={{
        margin: 0,
        padding: '12px',
        background: 'transparent',
        fontSize: '11px',
        lineHeight: '20px',
      }}
      codeTagProps={{
        style: {
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          fontSize: '11px',
        },
      }}
      lineNumberStyle={{
        minWidth: '2.2em',
        paddingRight: '0.9em',
        marginRight: '0.9em',
        borderRight: '1px solid #e2e8f0',
        color: '#94a3b8',
        userSelect: 'none',
      }}
    >
      {code}
    </SyntaxHighlighter>
  );
}
