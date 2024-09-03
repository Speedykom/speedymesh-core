import Image from 'next/image';

export default function InputPorts() {
  return (
    <div>
      <h1 className="text-lg font-medium py-2">
        Information about the input port
      </h1>
      <div className="w-20 h-20 border-gray-300 border-[1px] rounded-md relative cursor-pointer my-3">
        <Image
          src={'/input-data-link.png'}
          height={60}
          width={60}
          className="mx-auto"
          alt=""
        />
        <p className="absolute bottom-0 left-6 text-gray-500">link</p>
      </div>
      <div className="flex flex-row">
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">Name</p>
            <p>Input 1-2</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">Type</p>
            <p>S3 Bucket</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">Description</p>
            <p>Covid Number of deaths</p>
          </div>
        </div>
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">ID</p>
            <p>1212</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">Location</p>
            <p>covid.cases</p>
          </div>
        </div>
      </div>
    </div>
  );
}
