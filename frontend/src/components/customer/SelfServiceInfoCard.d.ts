import type { ReactNode } from 'react';

export interface SelfServiceInfoCardProps {
  title?: string;
  useCustomTitle?: boolean;
  ruleConfig?: Record<string, string> | null;
  cashOpen?: boolean;
  ironText?: string | null;
  ironMode?: string;
  ironDate?: string | null;
  ironTime?: string | null;
  date?: string | null;
  earlyMinutes?: number;
  deadlineHour?: number;
  showPaymentLine?: boolean;
  extraItems?: ReactNode[];
  defaultExpanded?: boolean;
  className?: string;
}

export default function SelfServiceInfoCard(props: SelfServiceInfoCardProps): JSX.Element;
