import {
  Button,
  Card,
  Select,
  SelectItem,
  Textarea,
  TextInput,
} from '@tremor/react';
import { useState } from 'react';
import { IoIosCloseCircle } from 'react-icons/io';

export default function CreateContractStep() {
  const [models, setModels] = useState<Array<number>>([1]);
  function addModel() {
    setModels([...models, models.length + 1]);
  }

  function deleteModel(id: number) {
    setModels(models.filter((e) => e !== id));
  }
  return (
    <div>
      <div className="absolute top-6 space-y-2">
        <h1 className="font-semibold text-lg">Create New Data Contract</h1>
        <p className="text-gray-500">Describe the models of your output port</p>
      </div>
      <div className="space-y-4 mt-7">
        <Button
          onClick={addModel}
          className="text-gray-600 border-[1px] border-gray-600 hover:border-gray-700 bg-transparent hover:bg-transparent hover:text-gray-700"
        >
          Add New Model
        </Button>
        {models.map((e: number) => (
          <Card key={e} className="w-[590px] px-4 py-2">
            <div
              className="absolute top-0 right-0 m-1 cursor-pointer"
              onClick={() => deleteModel(e)}
            >
              <IoIosCloseCircle className="text-gray-400" size={20} />
            </div>
            <div className="space-y-4">
              <div className="flex flex-row gap-x-3">
                <div className="basis-1/2 space-y-1">
                  <p className="font-semibold">Model</p>
                  <TextInput placeholder="Table Name" />
                </div>
                <div className="basis-1/2 space-y-1">
                  <p className="font-semibold">Type</p>
                  <div className="text-gray-500 text-sm font-semibold">
                    Postgres Table (By Default)
                  </div>
                </div>
              </div>
              <div className="w-full mx-auto space-y-1">
                <p className="font-semibold">Description</p>
                <Textarea
                  placeholder="Write some Model description ..."
                  className=""
                />
              </div>
              <div className="space-y-1">
                <p className="font-semibold">Fields</p>
                <Card className="px-3 py-2">
                  <div>
                    <div className="flex flex-row mx-auto gap-x-1 space-y-1">
                      <TextInput
                        className="basis-2/6"
                        placeholder="Field Name"
                      />
                      <Select
                        className="basis-4/6"
                        placeholder="Select Field Type"
                      >
                        <SelectItem value="1">varchar</SelectItem>
                        <SelectItem value="2">number</SelectItem>
                        <SelectItem value="3">boolean</SelectItem>
                        <SelectItem value="3">date</SelectItem>
                      </Select>
                      <TextInput
                        className="basis-2/6"
                        placeholder="Sem. Description"
                      />
                    </div>
                  </div>
                  <div className="relative mt-14">
                    <div className="absolute bottom-0 right-0">
                      <Button className="!text-sm text-gray-600 border-[1px] border-gray-600 hover:border-gray-700 bg-transparent hover:bg-transparent hover:text-gray-700">
                        Add Field
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
