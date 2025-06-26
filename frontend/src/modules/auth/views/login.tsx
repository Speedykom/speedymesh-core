import { useAuth } from '@/common/hooks/use-auth';
import { Button } from '@tremor/react';
import Image from 'next/image';

export default function LoginForm() {
  const { signInWithKeyCloak } = useAuth();
  return (
    <>
      <div className="hidden md:flex flex-row justify-center items-center h-[80vh] gap-x-40">
        <div className="space-y-10">
          <div className="space-y-2">
            <h1 className="font-bold text-5xl">Welcome To SpeedyMesh</h1>
          </div>
          <Button
            type="button"
            className="w-96 bg-[#3B81F5] hover:bg-[#3B81F5] text-white rounded-sm border-0 py-4 text-sm"
            onClick={signInWithKeyCloak}
          >
            Log In
          </Button>
        </div>
        <div>
          <Image
            src={'/speedykom/speedykom-logo.png'}
            width={360}
            height={360}
            alt={'Speedykom logo'}
          />
        </div>
      </div>
      <div className="flex md:hidden flex-col justify-center items-center h-[80vh] px-4">
        <div className="mb-8">
          <Image
            src={'/speedykom/speedykom-logo.png'}
            width={240}
            height={240}
            alt={'SpeedyMesh logo'}
          />
        </div>
        <div className="space-y-6 text-center">
          <div className="space-y-2">
            <h1 className="font-bold text-3xl">Welcome To SpeedyMesh</h1>
          </div>
          <Button
            type="button"
            className="w-full max-w-xs bg-[#3B81F5] hover:bg-[#3B81F5] text-white rounded-sm border-0 py-3 text-sm"
            onClick={signInWithKeyCloak}
          >
            Log In
          </Button>
        </div>
      </div>
      <div className="flex justify-center items-end h-[20vh]">
        <Image
          src={'/speedykom/speedykom-logo.png'}
          width={300}
          height={300}
          alt="SpeedyMesh logo"
        />
      </div>
    </>
  );
}
