import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  isOpen: true,
  isVisibleInFullscreen: true,
};

const sidebarSlice = createSlice({
  name: 'sidebar',
  initialState,
  reducers: {
    openSidebar: (state) => {
      state.isOpen = true;
    },
    closeSidebar: (state) => {
      state.isOpen = false;
    },
    setMenuVisibility: (state, action) => {
      state.isVisibleInFullscreen = action.payload;
    },
  },
});

export const { openSidebar, closeSidebar, setMenuVisibility } =
  sidebarSlice.actions;

export default sidebarSlice.reducer;

// Selector to get the effective visibility state
export const selectMenuVisibility = (state: any) => {
  return state.sidebar.isOpen && state.sidebar.isVisibleInFullscreen;
};
