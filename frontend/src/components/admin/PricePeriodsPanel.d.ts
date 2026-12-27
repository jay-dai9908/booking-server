export interface PricePeriodsPanelProps {
  onToast?: (msg: string) => void;
  onPeriodsChanged?: () => void;
}

export default function PricePeriodsPanel(props: PricePeriodsPanelProps): JSX.Element;
