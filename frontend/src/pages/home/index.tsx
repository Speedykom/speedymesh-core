import Image from 'next/image';
import { MdKeyboardArrowDown } from 'react-icons/md';
import {
  FaYoutube,
  FaLinkedin,
  FaInstagram,
  FaFacebookF,
  FaTwitter,
} from 'react-icons/fa';

export default function Home() {
  const sections = [
    {
      title: 'Data Integration and Analytics',
      description:
        'Simplify your workflow with our intuitive data integration tools. Effortlessly connect and consolidate data from multiple sources, ensuring you have everything you need in one place.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
    {
      title: 'Capacity Building With SpeedyMesh',
      description:
        'Simplify your workflow with our intuitive data integration tools. Effortlessly connect and consolidate data from multiple sources, ensuring you have everything you need in one place.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: true,
    },
    {
      title: 'Decision Making: Situation Room',
      description:
        'Simplify your workflow with our intuitive data integration tools. Effortlessly connect and consolidate data from multiple sources, ensuring you have everything you need in one place.',
      imgSrc: '/speedymesh/speedymesh.png',
      reverse: false,
    },
  ];
  const navItems = ['Home', 'Solutions', 'Community', 'Resources', 'Contact'];
  return (
    <div>
      <div className="flex flex-row max-w-7xl space-x-28 justify-center py-7">
        <div>
          <Image
            src={'/speedymesh/speedymesh.png'}
            width={150}
            height={150}
            priority
            alt=""
          />
        </div>
        <div className="flex flex-row items-center space-x-5">
          {navItems.map((item, index) => (
            <div
              key={index}
              className={`text-sm ${item === 'Home' ? 'text-[#00764B]' : 'text-[#8F9BB7]'}`}
            >
              {item}
            </div>
          ))}
        </div>
        <div className="flex flex-row space-x-2">
          <div className="flex flex-row space-x-3">
            <div className="h-10 w-10 bg-black rounded-full"></div>
            <div>
              <div className="flex flex-row items-center font-medium text-sm">
                Akara Simon <MdKeyboardArrowDown size={22} />
              </div>
              <span className="text-[#8F9BB7] text-sm">Admin</span>
            </div>
          </div>
          <Image
            className="h-8 w-8"
            src={'/speedymesh/notification.png'}
            width={25}
            height={25}
            priority
            alt=""
          />
        </div>
      </div>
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
                  <button className="bg-[#00764B] px-4 py-3 text-white text-sm rounded-md">
                    Go To Workspace
                  </button>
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
