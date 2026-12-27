import type { ComponentType } from 'react';

export interface StepIndicatorProps {
  steps?: string[];
  currentStep?: number | string;
  className?: string;
}

declare const StepIndicator: ComponentType<StepIndicatorProps>;
export default StepIndicator;
