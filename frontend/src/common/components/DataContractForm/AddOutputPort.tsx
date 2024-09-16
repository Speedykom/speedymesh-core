import { TextInput } from '@tremor/react';

export default function OutputPortForm() {
  return (
    <div>
      <div className="absolute top-6 space-y-2">
        <h1 className="font-semibold text-lg">Add Output Port</h1>
        <p className="text-gray-500">
          Add an output port to data product{' '}
          <span className="font-semibold">XY</span>
        </p>
      </div>
      <div className="space-y-4 mt-12">
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">Type</div>
          <p className="font-normal text-sm text-gray-700">
            S3 Bucket (By Default)
          </p>
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">Location</div>
          <TextInput
            className="max-w-xs"
            placeholder="S3 Bucket Path"
            required
          />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">Endpoint URL</div>
          <TextInput className="max-w-xs" placeholder="S3 URL" required />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">Format</div>
          <TextInput
            className="max-w-xs"
            placeholder="Enter data format (e.g., CSV, JSON)"
          />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">Delimiter</div>
          <TextInput className="max-w-xs" placeholder="Enter Delimiter" />
        </div>
      </div>
    </div>
  );
}
