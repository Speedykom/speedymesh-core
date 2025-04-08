import { useAuth } from '@/common/hooks/use-auth';
import { Button } from '@tremor/react';
import Image from 'next/image';

export default function LoginForm() {
  const { signInWithKeyCloak } = useAuth();
  return (
    <>
      <div className="flex flex-row justify-center items-center h-[80vh] gap-x-40">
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
            alt={''}
          />
        </div>
      </div>
      <div className="flex justify-center items-end h-[20vh]">
        <Image src={'/speedymesh/speedymesh.png'} width={300} height={300} alt="" />
      </div>
    </>
  );
}
