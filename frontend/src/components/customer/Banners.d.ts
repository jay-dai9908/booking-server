import type { ComponentType, ReactNode } from 'react';

export interface BannerProps {
  children?: ReactNode;
  message?: ReactNode;
  text?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export interface NoticeBoxProps {
  children?: ReactNode;
  title?: string;
  className?: string;
}

export interface SoftBoxProps {
  children?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

export declare const InfoBanner: ComponentType<BannerProps>;
export declare const WarnBanner: ComponentType<BannerProps>;
export declare const ErrorBanner: ComponentType<BannerProps>;
export declare const SaveBanner: ComponentType<BannerProps>;
export declare const NoticeBox: ComponentType<NoticeBoxProps>;
export declare const SoftBox: ComponentType<SoftBoxProps>;
export default InfoBanner;
