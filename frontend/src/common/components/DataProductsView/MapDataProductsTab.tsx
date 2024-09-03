import { Card } from '@tremor/react';
import { FaRegArrowAltCircleRight } from 'react-icons/fa';
import { Handle, Position, ReactFlow } from '@xyflow/react';

const CustomNodeInput = ({
  data,
}: {
  data: {
    title: string;
    description: string;
  };
}) => {
  return (
    <div
      className="rounded-sm shadow-xl w-[250px] max-w-[350px] flex flex-col border-slate-600 border-[.5px]"
      style={{
        fontFamily: 'Helvetica',
      }}
    >
      <h3
        style={{
          fontSize: '10px',
          padding: '0px 5px',
        }}
        className="bg-gray-200 uppercase text-gray-700 rounded-sm border-b-slate-600 border-[.5px] font-normal h-6 flex items-center"
      >
        {data.title}
      </h3>
      <p
        style={{
          fontSize: '20px',
          padding: '0px 5px',
        }}
        className="font-bold whitespace-nowrap h-11 flex items-center"
      >
        {data.description}
      </p>
      <Handle type="source" position={Position.Right} />
    </div>
  );
};

const CustomNodeOutput = ({
  data,
}: {
  data: {
    title: string;
    description: string;
  };
}) => {
  return (
    <div
      className="rounded-sm shadow-xl w-[250px] max-w-[350px] flex flex-col border-slate-600 border-[.5px]"
      style={{
        fontFamily: 'Helvetica',
      }}
    >
      <h3
        style={{
          fontSize: '10px',
          padding: '0px 5px',
        }}
        className="bg-gray-200 uppercase text-gray-700 rounded-sm border-b-slate-600 border-[.5px] font-normal h-6 flex items-center"
      >
        {data.title}
      </h3>
      <p
        style={{
          fontSize: '20px',
          padding: '0px 5px',
        }}
        className="font-bold whitespace-nowrap h-11 flex items-center"
      >
        {data.description}
      </p>
      <Handle type="target" position={Position.Left} />
    </div>
  );
};

const CustomNode = ({
  data,
}: {
  data: {
    title: string;
    description: string;
  };
}) => {
  return (
    <div
      className="rounded-sm shadow-xl w-[250px] max-w-[350px] flex flex-col border-slate-600 border-[.5px]"
      style={{
        fontFamily: 'Helvetica',
      }}
    >
      <h3
        style={{
          fontSize: '10px',
          padding: '0px 5px',
        }}
        className="bg-gray-200 uppercase text-gray-700 rounded-sm border-b-slate-600 border-[.5px] font-normal h-6 flex items-center"
      >
        {data.title}
      </h3>
      <p
        style={{
          fontSize: '20px',
          padding: '0px 5px',
        }}
        className="font-bold whitespace-nowrap h-11 flex items-center"
      >
        {data.description}
      </p>
      <Handle type="source" position={Position.Right} />
      <Handle type="target" position={Position.Left} />
    </div>
  );
};

const nodeTypes = {
  customNode: CustomNode,
  customInput: CustomNodeInput,
  customOutput: CustomNodeOutput,
};

const nodes = [
  {
    id: '1',
    position: { x: 50, y: 70 },
    data: { title: 'data source', description: 'covid-pipeline' },
    type: 'customInput',
  },
  {
    id: '2',
    data: { title: 'data source', description: 'Covid-19 50 Deaths' },
    type: 'customNode',
    position: { x: 400, y: 70 },
  },
  {
    id: '3',
    data: { title: 'data source', description: 'Covid-19 +50 Deaths' },
    type: 'customOutput',
    position: { x: 750, y: 70 },
  },
  {
    id: '4',
    data: { title: 'data source', description: 'covid-pipeline' },
    type: 'customInput',
    position: { x: 50, y: 180 },
  },
];

const edges = [
  { id: '1-2', source: '1', target: '2', animated: true },
  { id: '1-4', source: '4', target: '2', animated: true },
  { id: '2-3', source: '2', target: '3', animated: true },
];

export default function MapDataProductsTab() {
  return (
    <>
      <div className="font-bold text-2xl my-5">Data Map</div>
      <div className="h-[20rem] !w-full border-[.3px] border-gray-200">
        <ReactFlow
          nodeTypes={nodeTypes}
          nodes={nodes}
          edges={edges}
          zoomOnScroll={false}
          zoomOnPinch={false}
        ></ReactFlow>
      </div>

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
