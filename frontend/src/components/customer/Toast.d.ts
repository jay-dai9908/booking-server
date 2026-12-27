import type { ComponentType, ReactNode } from 'react';

export interface ToastOptions {
  type?: 'info' | 'success' | 'error';
}

export interface ToastContextValue {
  show: (message: string, options?: ToastOptions) => void;
}

export declare function showCustomerToast(message: string, options?: ToastOptions): void;
export declare const useToast: () => ToastContextValue;
export declare const ToastProvider: ComponentType<{ children?: ReactNode }>;
