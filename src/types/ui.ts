export interface CursorTooltipData {
  visible: boolean;
  x: number;
  y: number;
  distance: string;
  azimuth: string;
  /** A value being typed while drawing a line, shown in place of the measured one. */
  typing?: { field: 'azimuth' | 'distance'; text: string };
}
