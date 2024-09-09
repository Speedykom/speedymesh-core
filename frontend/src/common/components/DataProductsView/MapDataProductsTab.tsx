import { ISelectedTabs } from '@/pages/data-products/[id]';
import { Handle, Position, ReactFlow } from '@xyflow/react';
import { Dispatch, SetStateAction } from 'react';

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

const proOptions = { hideAttribution: true };

export default function MapDataProductsTab({
  setSelectedTabs,
}: {
  setSelectedTabs: Dispatch<SetStateAction<ISelectedTabs>>;
}) {
  function handleFlow() {
    setSelectedTabs((prevState: any) => ({
      ...prevState,
      tabsListOne: 1,
    }));
  }

  function handleNodeClick() {
    setSelectedTabs((prevState: any) => ({
      ...prevState,
      tabsListOne: 0,
    }));
  }

  return (
    <>
      <div className="font-bold text-2xl my-5">Data Map</div>
      <div className="h-[20rem] !w-full border-[.3px] border-gray-200 mb-8">
        <ReactFlow
          nodeTypes={nodeTypes}
          nodes={nodes}
          edges={edges}
          zoomOnScroll={false}
          zoomOnPinch={false}
          onEdgeClick={handleFlow}
          onNodeClick={handleNodeClick}
          proOptions={proOptions}
          fitView
        ></ReactFlow>
      </div>
    </>
  );
}
