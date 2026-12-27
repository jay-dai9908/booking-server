export interface KioskIconDef {
  name: string;
  inner: string;
}

export interface KioskPaletteColor {
  label: string;
  bg: string;
  text: string;
}

export declare const KIOSK_ICONS: Record<string, KioskIconDef>;
export declare const KIOSK_PALETTE: Record<string, KioskPaletteColor> & {
  grey: KioskPaletteColor;
};
