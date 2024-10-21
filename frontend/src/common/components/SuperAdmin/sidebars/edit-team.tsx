import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';

export default function EditTeam() {
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">Edit Team</div>
      <p className="text-accent opacity-70">
        Please create an admin for the organization
      </p>
      <div className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="">Team Name</label>
          <TextInput placeholder="Team 1" />
        </div>
        <div>
          <label htmlFor="">Team Admin</label>
          <Select defaultValue="1">
            <SelectItem value="1">John Doe</SelectItem>
            <SelectItem value="2">Test One</SelectItem>
          </Select>
        </div>
        <Button className="mb-5">Create</Button>
      </div>
    </div>
  );
}
