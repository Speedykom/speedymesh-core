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
            <h3 className="text-[#8A8A8A] text-lg">
              SpeedyMesh Data Platform.
            </h3>
          </div>
          <Button
            type="button"
            className="w-96 bg-[#00764B] hover:bg-[#00764B] text-white rounded-sm border-0 py-4 text-sm"
            onClick={signInWithKeyCloak}
          >
            Log In
          </Button>
        </div>
        <div>
          <Image
            src={'/speedymesh/speedymesh.png'}
            width={360}
            height={360}
            alt={'SpeedyMesh logo'}
          />
        </div>
      </div>
      <div className="flex md:hidden flex-col justify-center items-center h-[80vh] px-4">
        <div className="mb-8">
          <Image
            src={'/speedymesh/speedymesh.png'}
            width={240}
            height={240}
            alt={'SpeedyMesh logo'}
          />
        </div>
        <div className="space-y-6 text-center">
          <div className="space-y-2">
            <h1 className="font-bold text-3xl">Welcome To SpeedyMesh</h1>
            <h3 className="text-[#8A8A8A] text-base">
              SpeedyMesh Data Platform.
            </h3>
          </div>
          <Button
            type="button"
            className="w-full max-w-xs bg-[#00764B] hover:bg-[#00764B] text-white rounded-sm border-0 py-3 text-sm"
            onClick={signInWithKeyCloak}
          >
            Log In
          </Button>
        </div>
      </div>
      <div className="flex justify-center items-end h-[20vh]">
        <Image
          src={'/speedymesh/speedymesh.png'}
          width={300}
          height={300}
          alt="SpeedyMesh logo"
        />
      </div>
    </>
  );
}
