import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  isOpen: true,
  isVisibleInFullscreen: true,
  isExpanded: true,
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
    setExpanded: (state, action: { payload: boolean }) => {
      state.isExpanded = action.payload;
    },
  },
});

export const { openSidebar, closeSidebar, setMenuVisibility, setExpanded } =
  sidebarSlice.actions;

export default sidebarSlice.reducer;

// Selector to get the effective visibility state
export const selectMenuVisibility = (state: any) => {
  return state.sidebar.isOpen && state.sidebar.isVisibleInFullscreen;
};

// Selector for collapsed/expanded state
export const selectSidebarExpanded = (state: any) => state.sidebar.isExpanded;
