import { Code2 } from 'lucide-react';
import type React from 'react';

interface YamlPreviewProps {
  content: string;
  title?: string;
}

export function YamlPreview({
  content,
  title = 'YAML Preview',
}: YamlPreviewProps) {
  const highlightYaml = (yamlString: string) => {
    return yamlString.split('\n').map((line, index) => {
      const parts: React.ReactNode[] = [];
      let remainingLine = line;

      const indentMatch = remainingLine.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1] : '';
      remainingLine = remainingLine.slice(indent.length);

      if (indent) {
        parts.push(
          <span key="indent" className="text-transparent">
            {indent}
          </span>
        );
      }

      if (remainingLine.startsWith('- ')) {
        parts.push(
          <span key="array" className="text-red-400 font-bold">
            -{' '}
          </span>
        );
        remainingLine = remainingLine.slice(2);
      }

      const commentMatch = remainingLine.match(/^(.*)(\s*#.*)$/);
      if (commentMatch) {
        remainingLine = commentMatch[1];
        const comment = commentMatch[2];

        const nonCommentParts = processNonCommentLine(remainingLine);
        parts.push(...nonCommentParts);

        parts.push(
          <span key="comment" className="text-gray-400 italic">
            {comment}
          </span>
        );
      } else {
        const lineParts = processNonCommentLine(remainingLine);
        parts.push(...lineParts);
      }

      return (
        <div key={index} className="flex">
          <span className="text-gray-500 text-xs mr-4 select-none w-8 text-right">
            {index + 1}
          </span>
          <span className="flex-1">
            {parts.length > 0 ? parts : <span>&nbsp;</span>}
          </span>
        </div>
      );
    });
  };

  const processNonCommentLine = (line: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];

    const keyValueMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.*)$/);
    if (keyValueMatch) {
      const key = keyValueMatch[1];
      const value = keyValueMatch[2];

      parts.push(
        <span key="key" className="text-primary-300 font-semibold">
          {key}
        </span>
      );
      parts.push(
        <span key="colon" className="text-gray-300">
          :{' '}
        </span>
      );

      if (value) {
        if (value.match(/^".*"$/)) {
          parts.push(
            <span key="string" className="text-emerald-400">
              {value}
            </span>
          );
        } else if (value.match(/^\d+$/)) {
          parts.push(
            <span key="number" className="text-violet-400">
              {value}
            </span>
          );
        } else if (value.match(/^(true|false)$/)) {
          parts.push(
            <span key="boolean" className="text-amber-400">
              {value}
            </span>
          );
        } else if (value === '[]' || value === '{}') {
          parts.push(
            <span key="empty" className="text-gray-400">
              {value}
            </span>
          );
        } else {
          parts.push(
            <span key="value" className="text-gray-200">
              {value}
            </span>
          );
        }
      }
    } else if (line.trim()) {
      parts.push(
        <span key="content" className="text-gray-200">
          {line}
        </span>
      );
    }

    return parts;
  };

  return (
    <div className="bg-white rounded-lg border border-primary-200 overflow-hidden shadow-sm">
      <div className="px-4 py-3 bg-primary-50 border-b border-primary-200">
        <div className="flex items-center space-x-2">
          <Code2 className="w-4 h-4 text-primary-600" />
          <h3 className="text-sm font-medium text-primary-900">{title}</h3>
        </div>
      </div>
      <div className="p-4 bg-primary-950 text-primary-50 overflow-x-auto">
        <pre className="text-sm font-mono leading-relaxed">
          {highlightYaml(content)}
        </pre>
      </div>
    </div>
  );
}
