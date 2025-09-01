export enum ElementType {
  TEXT = 'TEXT',
  SVG = 'SVG',
  IMAGE = 'IMAGE',
  AUDIO = 'AUDIO',
}

export interface CanvasElement {
  id: string;
  type: ElementType;
  content: string; // Text, SVG code, or Image data URL
  name?: string; // For audio file names
  x: number;
  y: number;
  width: number;
  height: number;
  delay: number; // in seconds
  duration: number; // in seconds
  rotation: number;
  color: string;
  fontSize?: number;
  fontFamily?: string;
  visible: boolean;
  hand?: HandSettings;
}

export interface CameraKeyframe {
    id: string;
    time: number; // in seconds
    x: number;
    y: number;
    zoom: number; // e.g., 1 is normal, 2 is 2x zoom
}

export enum HandAnimationStyle {
  REALISTIC = 'REALISTIC',
  BOUNCY = 'BOUNCY',
  ROBOTIC = 'ROBOTIC',
  NERVOUS = 'NERVOUS',
}

export interface HandSettings {
  size: number; // in pixels
  wobbleIntensity: number; // arbitrary unit
  src: string; // URL of the hand image
  animationStyle: HandAnimationStyle;
}