import { Card } from '@tremor/react';
import { FaRegArrowAltCircleRight } from 'react-icons/fa';

export default function MapDataProductsTab() {
  return (
    <>
      <div className="font-bold text-2xl my-5">Data Map</div>

      <section className="grid grid-rows-1 grid-cols-11 gap-3 max-w-6xl mt-3 mb-7">
        <Card className=" row-span-1 col-span-3 flex flex-col gap-y-3 h-[25rem]">
          <Card className="h-[50%] w-full flex flex-col justify-center">
            <p className="text-2xl text-[#1E1E1E] font-bold">Data Source</p>
            <p className="text-[#1E1E1E]">Covid-Pipeline</p>
          </Card>
          <Card className="h-[50%] w-full flex flex-col justify-center">
            <p className="text-2xl font-bold text-[#1E1E1E]">Data Source</p>
            <p className="text-[#1E1E1E]">Covid-Pipeline</p>
          </Card>
        </Card>
        <div className="row-span-1 col-span-1 my-6 mx-auto">
          <FaRegArrowAltCircleRight size={70} />
        </div>
        <Card className=" row-span-1 col-span-3 flex flex-col gap-y-3 h-[25rem]">
          <Card className="h-[50%] w-full flex flex-col justify-center">
            <p className="text-2xl text-[#1E1E1E] font-bold">Data Source</p>
            <p className="text-[#1E1E1E]">Covid 19 50 Deaths</p>
          </Card>
        </Card>
        <div className="row-span-1 col-span-1 my-6 mx-auto">
          <FaRegArrowAltCircleRight size={70} />
        </div>
        <Card className=" row-span-1 col-span-3 flex flex-col gap-y-3 h-[25rem]">
          <Card className="h-[50%] w-full flex flex-col justify-center">
            <p className="text-2xl text-[#1E1E1E] font-bold">Data Source</p>
            <p className="text-[#1E1E1E]">Covid 19 +50 Deaths</p>
          </Card>
        </Card>
      </section>
    </>
  );
}
