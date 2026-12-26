import type { ComponentType } from 'react';

export interface PrinterStatus {
  online: boolean;
  state: string;
  label: string;
}

export interface PrinterStatusLineProps {
  printer?: PrinterStatus;
  onClick?: (() => void) | null;
  className?: string;
}

declare const PrinterStatusLine: ComponentType<PrinterStatusLineProps>;
export default PrinterStatusLine;
