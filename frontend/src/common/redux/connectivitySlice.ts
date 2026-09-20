import { createSlice } from '@reduxjs/toolkit';

// One failed request is not proof the server is gone: a dropped connection, a
// proxy restart or a cold upstream can fail a single call and answer the next
// one. Only raise the full-screen overlay once this many requests have failed
// with no successful response in between, so a tiny blip does not throw the
// user out of what they were doing.
export const SERVER_UNAVAILABLE_THRESHOLD = 2;

interface ConnectivityState {
  isServerUnavailable: boolean;
  consecutiveFailures: number;
}

const initialState: ConnectivityState = {
  isServerUnavailable: false,
  consecutiveFailures: 0,
};

const connectivitySlice = createSlice({
  name: 'connectivity',
  initialState,
  reducers: {
    serverUnavailableDetected: (state) => {
      state.consecutiveFailures += 1;
      if (state.consecutiveFailures >= SERVER_UNAVAILABLE_THRESHOLD) {
        state.isServerUnavailable = true;
      }
    },
    // Any response we actually received — a success or a handled HTTP error
    // such as a JSON 4xx/5xx — means the server answered, so the failure streak
    // starts over and the overlay can come down.
    serverReachable: (state) => {
      state.consecutiveFailures = 0;
      state.isServerUnavailable = false;
    },
  },
});

export const { serverUnavailableDetected, serverReachable } =
  connectivitySlice.actions;

export default connectivitySlice.reducer;

export const selectIsServerUnavailable = (state: any) =>
  state.connectivity.isServerUnavailable as boolean;
