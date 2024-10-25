import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';

export default function CreateOrg() {
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">Create Organization</div>
      <p className="text-accent opacity-70">
        Please create an admin for the organization
      </p>
      <div className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="">Organization Name</label>
          <TextInput placeholder="Org 1" />
        </div>
        <div>
          <label htmlFor="">Organization Admin</label>
          <Select defaultValue="1">
            <SelectItem value="1">Doe John</SelectItem>
            <SelectItem value="2">Org One</SelectItem>
          </Select>
        </div>
        <Button className="mb-5">Create</Button>
      </div>
    </div>
  );
}
