import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  isOpen: true,
  isVisibleInFullscreen: true,
  isSidebarExpanded: true,
  isMobileNavOpen: false,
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
    toggleMobileNav: (state) => {
      state.isMobileNavOpen = !state.isMobileNavOpen;
    },
    closeMobileNav: (state) => {
      state.isMobileNavOpen = false;
    },
  },
});

export const {
  openSidebar,
  closeSidebar,
  setMenuVisibility,
  setSidebarExpanded,
  toggleMobileNav,
  closeMobileNav,
} = sidebarSlice.actions;

export default sidebarSlice.reducer;

export const selectMenuVisibility = (state: any) =>
  state.sidebar.isOpen && state.sidebar.isVisibleInFullscreen;

export const selectSidebarExpanded = (state: any) =>
  state.sidebar.isSidebarExpanded as boolean;

export const selectMobileNavOpen = (state: any) =>
  state.sidebar.isMobileNavOpen as boolean;
