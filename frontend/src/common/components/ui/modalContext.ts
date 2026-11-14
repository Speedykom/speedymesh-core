import { createContext } from 'react';

/** True inside a Modal: a Dropdown there opens in the flow of the pop-up, so
 * the pop-up grows (and its body scrolls) instead of the list hanging out. */
export const InModalContext = createContext(false);
