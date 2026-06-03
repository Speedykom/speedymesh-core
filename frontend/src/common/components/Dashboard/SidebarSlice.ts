import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  isOpen: true,
  isVisibleInFullscreen: true,
  isSidebarExpanded: true,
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
    setSidebarExpanded: (state, action: { payload: boolean }) => {
      state.isSidebarExpanded = action.payload;
    },
  },
});

export const {
  openSidebar,
  closeSidebar,
  setMenuVisibility,
  setSidebarExpanded,
} = sidebarSlice.actions;

export default sidebarSlice.reducer;

export const selectMenuVisibility = (state: any) =>
  state.sidebar.isOpen && state.sidebar.isVisibleInFullscreen;

export const selectSidebarExpanded = (state: any) =>
  state.sidebar.isSidebarExpanded as boolean;
