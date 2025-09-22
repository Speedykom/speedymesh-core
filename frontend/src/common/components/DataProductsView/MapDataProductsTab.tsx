import { ISelectedTabs } from '@/pages/data-products/[id]';
import { Handle, Position, ReactFlow } from '@xyflow/react';
import { Dispatch, SetStateAction, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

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

const nodeTypes = {
  customInput: CustomNodeInput,
  customOutput: CustomNodeOutput,
};

export default function MapDataProductsTab({
  setSelectedTabs,
  dataProduct,
}: {
  setSelectedTabs: Dispatch<SetStateAction<ISelectedTabs>>;
  dataProduct: any;
}) {
  const [nodes, setNodes] = useState<
    {
      id: string;
      position: { x: number; y: number };
      data: { title: string; description: any };
      type: string;
    }[]
  >([]);

  const [edges, setEdges] = useState<
    {
      id: string;
      source: string;
      target: string;
      animated: boolean;
      label: string;
      labelStyle: { fill: string; fontFamily: string; fontSize: number };
      labelBgPadding: [number, number]; // Change to tuple with exactly two numbers
      labelBgBorderRadius: number;
      labelBgStyle: { fill: string; color: string; fillOpacity: number };
    }[]
  >([]);
  const { t } = useTranslation();

  useEffect(() => {
    if (!dataProduct?.data) return;

    const generateNodes = () => {
      const nodesList = [];
      const dataKeys = Object.keys(dataProduct.data);
      const rowHeight = 100;

      nodesList.push({
        id: 'source',
        position: { x: -150, y: (dataKeys.length * rowHeight) / 2 }, // Center vertically
        data: {
          title: t('dataProduct.dataMap.dataSource'),
          description:
            dataProduct.data_pipeline || t('dataProduct.dataMap.unknownSource'),
        },
        type: 'customInput',
      });

      nodesList.push({
        id: `output-${dataProduct}`,
        position: { x: 400, y: dataKeys.length * rowHeight },
        data: {
          title: t('dataProduct.dataMap.dataProduct'),
          description: dataProduct.name,
        },
        type: 'customOutput',
      });

      return nodesList;
    };

    const generateEdges = (nodes: any[]) => {
      const edgesList: {
        id: string;
        source: string;
        target: string;
        animated: boolean;
        label: string;
        labelStyle: { fill: string; fontFamily: string; fontSize: number };
        labelBgPadding: [number, number];
        labelBgBorderRadius: number;
        labelBgStyle: { fill: string; color: string; fillOpacity: number };
      }[] = [];

      // const inputSource =
      //   dataProduct.input_ports?.[0]?.source || 'Unknown Source';

      nodes.forEach((node) => {
        if (node.id !== 'source') {
          edgesList.push({
            id: `edge-source-${node.id}`,
            source: 'source',
            target: node.id, // Ensuring this is a string
            animated: true,
            label: t('dataProduct.dataMap.minio-s3-bucket'), // Ensuring this is a string
            labelStyle: { fill: '#666', fontFamily: 'Helvetica', fontSize: 12 },
            labelBgPadding: [8, 4], // Specifying as a tuple
            labelBgBorderRadius: 4,
            labelBgStyle: { fill: '#fff', color: '#fff', fillOpacity: 0.7 },
          });
        }
      });

      return edgesList;
    };

    const newNodes = generateNodes();
    const newEdges = generateEdges(newNodes);

    setNodes(newNodes);
    setEdges(newEdges);
  }, [dataProduct]);

  function handleFlow() {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
    setSelectedTabs((prevState) => ({
      ...prevState,
      tabsListOne: 1,
    }));
  }

  function handleNodeClick() {
    window.scrollTo({
      top: 0,
      behavior: 'smooth', // Enables smooth scrolling
    });
    setSelectedTabs((prevState) => ({
      ...prevState,
      tabsListOne: 0,
    }));
  }

  return (
    <>
      <div className="font-bold text-2xl my-5">
        {t('dataProduct.dataMap.dataMap')}
      </div>
      <div className="h-[20rem] !w-full border-[.3px] border-gray-200 mb-8">
        <ReactFlow
          nodeTypes={nodeTypes}
          nodes={nodes}
          edges={edges}
          zoomOnScroll={false}
          zoomOnPinch={false}
          onEdgeClick={handleFlow}
          onNodeClick={handleNodeClick}
          proOptions={{ hideAttribution: true }}
          fitView
        />
      </div>
    </>
  );
}
