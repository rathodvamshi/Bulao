import { useWindowDimensions } from "react-native";

export type PostJobResponsiveMetrics = {
  width: number;
  height: number;
  fontScale: number;
  isNarrow: boolean;
  isLargeFont: boolean;
  useSingleColumn: boolean;
  twoColWidth: "100%" | "48.5%";
  threeColWidth: "48.5%" | "31.5%";
  contentContainerStyle: {
    width: "100%";
    maxWidth: number;
    alignSelf: "center";
  };
  sheetScrollMaxHeight: number;
};

/**
 * Centralized responsive layout strategy for all 8 Job Posting V2 stages.
 * Adapts grids for small phones (<350dp), large accessibility fonts (>=1.35x),
 * and wide tablets/landscape viewports (centered 620dp max reading width).
 */
export function usePostJobResponsive(): PostJobResponsiveMetrics {
  const { width, height, fontScale } = useWindowDimensions();
  const isNarrow = width < 350;
  const isLargeFont = fontScale >= 1.35;
  const useSingleColumn = isNarrow || isLargeFont;

  return {
    width,
    height,
    fontScale,
    isNarrow,
    isLargeFont,
    useSingleColumn,
    twoColWidth: useSingleColumn ? "100%" : "48.5%",
    threeColWidth: useSingleColumn ? "48.5%" : "31.5%",
    contentContainerStyle: {
      width: "100%",
      maxWidth: 620,
      alignSelf: "center",
    },
    sheetScrollMaxHeight: Math.max(240, Math.round(height * 0.52)),
  };
}
