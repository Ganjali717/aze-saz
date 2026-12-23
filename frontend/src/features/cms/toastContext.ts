import { createContext, useContext } from 'react';

export interface ToastInput {
  text: string;
  /** Takes the action back («Geri al»); resolves to the text of the result. */
  undo?: () => Promise<string>;
  /** Something failed: red, stays until closed. */
  error?: boolean;
}

/** Shows a message at the bottom of the CMS; it stays when the page changes. */
export const ToastContext = createContext<(t: ToastInput) => void>(() => undefined);

export const useToast = () => useContext(ToastContext);
