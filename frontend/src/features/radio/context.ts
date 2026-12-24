import { createContext, useContext } from 'react';

export interface Radio {
  available: boolean;
  playing: boolean;
  toggle: () => void;
}
export const RadioContext = createContext<Radio>({ available: false, playing: false, toggle: () => undefined });
export const useRadio = () => useContext(RadioContext);
