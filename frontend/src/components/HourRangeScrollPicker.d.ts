export interface HourRangeScrollPickerProps {
  startTime: string;
  setStartTime: (time: string) => void;
  endTime: string;
  setEndTime: (time: string) => void;
}

export default function HourRangeScrollPicker(props: HourRangeScrollPickerProps): JSX.Element;
