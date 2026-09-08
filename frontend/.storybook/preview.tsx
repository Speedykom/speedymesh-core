import type { Preview } from '@storybook/nextjs';
import '../src/common/styles/globals.css';

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    options: {
      // Sort component groups (e.g. UI/Avatar, UI/Button) alphabetically
      storySort: (a, b) =>
        a.title === b.title
          ? 0
          : a.title.localeCompare(b.title, undefined, { numeric: true }),
    },
  },
  decorators: [
    (Story) => (
      <div style={{ minHeight: '100%', padding: '1.5rem' }}>{Story()}</div>
    ),
  ],
};

export default preview;
