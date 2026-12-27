import type { ComponentType, CSSProperties } from 'react';

export interface FloorGuideMapProps {
  floor: Record<string, unknown> | null | undefined;
  seatCodes?: string[];
  className?: string;
  style?: CSSProperties;
}

declare const FloorGuideMap: ComponentType<FloorGuideMapProps>;
export default FloorGuideMap;
