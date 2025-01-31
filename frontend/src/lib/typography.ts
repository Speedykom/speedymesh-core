import { Inter, Open_Sans } from 'next/font/google';

// for system
const inter = Inter({
  subsets: ['latin'],
  weight: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
  style: 'normal',
});

// for chatbot
const fira = Open_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '700'],
  style: 'normal',
});

export { inter, fira };
