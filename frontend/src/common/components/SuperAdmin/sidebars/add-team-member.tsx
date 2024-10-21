import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';

export default function AddTeamMember() {
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">Add Team Member</div>
      <p className="text-accent opacity-70">
        Please create a Team Member for the organzation
      </p>
      <div className="flex justify-center">
        <div className="border-[2px] border-primary rounded-full w-28 h-28 bg-gray-400 flex items-center text-center text-xs">
          <div className="mx-2 text-blue-700 font-semibold">
            Drop your image here
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="">First Name</label>
          <TextInput placeholder="John" />
        </div>
        <div>
          <label htmlFor="">Last Name</label>
          <TextInput placeholder="Doe" />
        </div>
        <div>
          <label htmlFor="">Username</label>
          <TextInput placeholder="john_doe" />
        </div>
        <div>
          <label htmlFor="">Email</label>
          <TextInput placeholder="hello@speedykom.de" />
        </div>
        <div>
          <label htmlFor="">Phone Number</label>
          <div>number etc.</div>
        </div>
        <div>
          <label htmlFor="">Country</label>
          <div className="my-2">
            {/* <ReactCountryDropdown
              onSelect={handleCountryChange}
              defaultCountry="TN"
            /> */}
          </div>
        </div>
        <div>
          <label htmlFor="">Role</label>
          <Select defaultValue="">
            <SelectItem value="1">Organization Admin</SelectItem>
            <SelectItem value="2">Team Admin</SelectItem>
            <SelectItem value="3">Super User</SelectItem>
          </Select>
        </div>
        <Button className="mb-5">Create</Button>
      </div>
    </div>
  );
}
