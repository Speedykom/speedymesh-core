import { Poppins, Source_Sans_3 } from 'next/font/google';

// for system
const inter = Poppins({
  subsets: ['latin'],
  weight: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
  style: 'normal',
});

// closest public match to HP Simplified (Dalton Maag) used in the landing page
const sourceSans = Source_Sans_3({
  subsets: ['latin'],
  weight: ['300', '400', '600', '700'],
  style: 'normal',
});

export { inter, sourceSans };
