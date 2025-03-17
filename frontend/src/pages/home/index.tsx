import Image from 'next/image';
import {
  FaYoutube,
  FaLinkedin,
  FaInstagram,
  FaFacebookF,
  FaTwitter,
} from 'react-icons/fa';
import TopBar from '@/common/components/Dashboard/TopBar';
import { useMediaQuery } from 'react-responsive';
import { useState } from 'react';
import Link from 'next/link';

export default function Home() {
  const sections = [
    {
      link: '/data-products',
      title: 'Data Integration and Analytics',
      description:
        'Simplify your workflow with our intuitive data integration tools. Effortlessly connect and consolidate data from multiple sources, ensuring you have everything you need in one place.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
    {
      link: '/data-piplines',
      title: 'Capacity Building With SpeedyMesh',
      description:
        'Explore an extensive collection of tutorials, courses, and resources tailored to all skill levels. Our Learning Hub equips you with the knowledge needed to navigate data integration and management confidently.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: true,
    },
    {
      link: '/dashboards',
      title: 'Decision Making: Situation Room',
      description:
        'Bring your data to life with our powerful visualization tools. Create stunning charts and graphs that transform complex information into clear, actionable insights for effective decision-making.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
  ];
  const navItems = ['Home', 'Solutions', 'Community', 'Resources', 'Contact'];

  const [showMobileNav, setShowMobileNav] = useState(false);
  const isTabletOrMobile = useMediaQuery({ query: '(max-width: 1024px)' });

  return (
    <div>
      <TopBar
        isOpen={showMobileNav}
        setIsOpen={setShowMobileNav}
        isTabletOrMobile={isTabletOrMobile}
      />
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex-shrink-0">
              <Image
                src={'/speedymesh/speedymesh.png'}
                width={140}
                height={140}
                priority
                alt="SpeedyMesh Logo"
                className="h-12 w-auto"
              />
            </div>

            <nav className="hidden lg:flex flex-1 justify-center">
              <div className="flex items-center space-x-8">
                {navItems.map((item, index) => (
                  <a
                    key={index}
                    href="#"
                    className={`text-sm font-medium transition-colors duration-200 ${
                      item === 'Home'
                        ? 'text-[#00764B] '
                        : 'text-[#8F9BB7] hover:text-[#00764B]'
                    }`}
                  >
                    {item}
                  </a>
                ))}
              </div>
            </nav>

            <div className="flex items-center space-x-4">
              <button className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                <Image
                  src={'/speedymesh/notification.png'}
                  width={24}
                  height={24}
                  priority
                  alt="Notifications"
                />
              </button>
            </div>
          </div>
        </div>
      </header>{' '}
      <div className="bg-[#00764B1A] py-20 flex flex-col space-y-6 items-center">
        <div className="uppercase text-[#00764B] text-xs font-medium tracking-widest">
          welcome to au-digital one health platform
        </div>
        <div className="font-bold text-5xl max-w-xl text-center">
          SpeedyMesh Data Platform
        </div>
        <div className="text-[#8F9BB7]">Connect and share data</div>
      </div>
      <div>
        <div className="text-center text-4xl font-bold my-16">
          Choose Your Workspace
        </div>
        <div className="space-y-12">
          {sections.map((section, index) => (
            <div
              key={index}
              className={`flex flex-row my-5 ${section.reverse ? 'flex-row-reverse' : ''}`}
            >
              <div className="flex-1 flex justify-center">
                <Image
                  src={section.imgSrc}
                  width={340}
                  height={340}
                  priority
                  alt=""
                />
              </div>
              <div className="flex-1 flex justify-center">
                <div className="space-y-3 max-w-[26rem]">
                  <div className="font-semibold text-3xl">{section.title}</div>
                  <div className="text-[#8F9BB7]">{section.description}</div>

                  <Link
                    prefetch
                    href={section.link}
                    className="bg-[#00764B] relative top-6 px-4 py-3 text-white text-sm rounded-md"
                  >
                    Go To Workspace
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="max-w-7xl mx-auto flex justify-between my-14">
        <div className="space-y-5">
          <div>
            <Image
              src={'/speedymesh/speedymesh.png'}
              width={300}
              height={300}
              priority
              alt=""
            />
          </div>
          <div className="text-[#8F9BB7] max-w-xs text-xs">
            Join us on your journey to unlock the full potential of your data!
          </div>
          <div className="flex flex-row space-x-2">
            <div>
              <FaYoutube size={15} color="00764B" />
            </div>
            <div>
              <FaLinkedin size={15} color="00764B" />
            </div>
            <div>
              <FaInstagram size={15} color="00764B" />
            </div>
            <div>
              <FaFacebookF size={15} color="00764B" />
            </div>
            <div>
              <FaTwitter size={15} color="00764B" />
            </div>
          </div>
        </div>
        <div className="flex flex-row space-x-12">
          <div>
            <div className="my-4 font-semibold">Plaform</div>
            <div className="text-[#8F9BB7]">Contribution</div>
            <div className="text-[#8F9BB7]">Maintenance</div>
            <div className="text-[#8F9BB7]">Contact</div>
          </div>
          <div>
            <div className="my-4 font-semibold">Resources</div>
            <div className="text-[#8F9BB7]">Q&A Forum</div>
            <div className="text-[#8F9BB7]">Best Practices</div>
            <div className="text-[#8F9BB7]">Reports</div>
          </div>
        </div>
      </div>
      <div className="text-center text-[#8F9BB7] my-4 text-sm">
        All Rights Reserved |{' '}
        <span className="underline text-[#00764B]">Terms and Conditions</span> |{' '}
        <span className="underline text-[#00764B]">Privacy Policy</span>
      </div>
    </div>
  );
}
