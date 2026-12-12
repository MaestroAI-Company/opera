import { useId, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Defs,
  Line,
  LinearGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  FontSizes,
  Fonts,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import Group from "./Group";

//samples the graph shows at once, older ones leave on the left
export const CHART_POINTS = 30;
const CHART_HEIGHT = 160;
const LINE_WIDTH = 2;
//narrowest bar, the width decides how many show
const BAR_WIDTH = Spacing.xxl2;
const BAR_GAP = Spacing.lg2;
//space between the parts of one bar
const BLOCK_GAP = Spacing.xs;
//a tiny part stays visible, fits its rounded corners
const MIN_BLOCK = Radius.sm * 2;
//dashed guides at these shares of the scale
const GUIDES = [0.25, 0.5, 0.75];
//one primary tint per part, follows the maestro accent
const PART_OPACITIES = [1, 0.6, 0.3];

export type ChartSeries = {
  //oldest first
  samples: number[];
  //top of the scale, follows the highest sample when missing
  max?: number;
};

//one slice of the total, listed under the graph
export type ChartPart = {
  label: string;
  value: number;
  text: string;
  //past values, stacks the graph
  samples?: number[];
};

type MetricChartProps = {
  label: string;
  //current value, already formatted
  now: string;
  series: ChartSeries;
  //already formatted values
  stats: { label: string; value: string }[];
  //who uses it, left out when unknown
  parts?: ChartPart[];
};

//live usage card with its figures
export default function MetricChart({
  label,
  now,
  series,
  stats,
  parts,
}: MetricChartProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const barGradId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [width, setWidth] = useState(0);
  //highest sample seen, never shrinks
  const peak = useRef(1);
  peak.current = Math.max(peak.current, ...series.samples);
  //headroom keeps a flat bar off the top edge
  const top = series.max ?? peak.current * 1.25;
  //as many bars as fit, they stretch to fill the width
  const slots = Math.max(
    1,
    Math.min(
      CHART_POINTS,
      Math.floor((width + BAR_GAP) / (BAR_WIDTH + BAR_GAP)),
    ),
  );
  const barWidth = (width - (slots - 1) * BAR_GAP) / slots;
  const shown = series.samples.slice(-slots);

  //parts stack bottom to top
  const stacked =
    parts?.every((part) => part.samples?.length === series.samples.length) &&
    series.samples.length > 0
      ? parts.map((part) => part.samples!.slice(-slots))
      : null;
  //blocks of one bar, bottom first
  const blocksOf = (j: number) => {
    const values = stacked ? stacked.map((samples) => samples[j]) : [shown[j]];
    const lit = values
      .map((value, k) => ({ k, height: (value / top) * CHART_HEIGHT }))
      .filter((block) => block.height > 0);
    //stacked in pixels so a grown block pushes the next one up
    let bottom = CHART_HEIGHT;
    return lit
      .map((block, i) => {
        //the gap comes out of the block below
        const room =
          i < lit.length - 1 ? block.height - BLOCK_GAP : block.height;
        const drawn = {
          k: block.k,
          bottom,
          top: Math.max(0, bottom - Math.max(MIN_BLOCK, room)),
        };
        bottom = drawn.top - BLOCK_GAP;
        return drawn;
      })
      .filter((block) => block.bottom - block.top >= LINE_WIDTH * 2);
  };

  //a part keeps its tint whatever its rank
  const tintOf = (part: ChartPart) => ({
    color: Colors.primary,
    opacity:
      PART_OPACITIES[(parts?.indexOf(part) ?? 0) % PART_OPACITIES.length],
  });
  //biggest first
  const ranked = parts && [...parts].sort((a, b) => b.value - a.value);
  const total = ranked?.reduce((sum, part) => sum + part.value, 0) ?? 0;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{label}</Text>
      <View style={styles.figures}>
        <Text style={styles.now} numberOfLines={1}>
          {now}
        </Text>
        <View style={styles.stats}>
          {stats.map((stat) => (
            <Text key={stat.label} style={styles.stat} numberOfLines={1}>
              {stat.label} {stat.value}
            </Text>
          ))}
        </View>
      </View>
      <Group>
        <View style={styles.chartPad}>
          <View
            style={styles.chart}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          >
            {width > 0 && (
              <Svg width={width} height={CHART_HEIGHT}>
                <Defs>
                  <LinearGradient id={barGradId} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={Colors.primary} />
                    <Stop offset="1" stopColor={Colors.primaryBright} />
                  </LinearGradient>
                </Defs>
                {GUIDES.map((share) => (
                  <Line
                    key={share}
                    x1={0}
                    y1={CHART_HEIGHT * share}
                    x2={width}
                    y2={CHART_HEIGHT * share}
                    stroke={Colors.border}
                    strokeWidth={LINE_WIDTH}
                    strokeDasharray="2 6"
                    strokeLinecap="round"
                  />
                ))}
                {shown.map((_, j) => {
                  //newest bar on the right edge
                  const x =
                    width - (shown.length - j) * (barWidth + BAR_GAP) + BAR_GAP;
                  return blocksOf(j).map((block) => (
                    <Rect
                      key={`${j}-${block.k}`}
                      x={x}
                      y={block.top}
                      width={barWidth}
                      height={block.bottom - block.top}
                      rx={Radius.sm}
                      fill={`url(#${barGradId})`}
                      opacity={PART_OPACITIES[block.k % PART_OPACITIES.length]}
                    />
                  ));
                })}
              </Svg>
            )}
          </View>
        </View>
      </Group>
      {ranked && total > 0 && (
        <Group style={styles.infoGroup}>
          {ranked.map((part) => (
            <View key={part.label} style={styles.part}>
              <Text style={[styles.label, tintOf(part)]} numberOfLines={1}>
                {part.label}
              </Text>
              <Text style={styles.value} numberOfLines={1}>
                {part.text}
              </Text>
            </View>
          ))}
        </Group>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      padding: Spacing.md,
      marginBottom: Spacing.xxl2,
    },
    title: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      paddingHorizontal: Spacing.md,
      marginBottom: Spacing.md,
    },
    figures: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.md,
      //last text before its group
      marginBottom: Spacing.md,
    },
    stats: {
      alignItems: "flex-end",
      gap: Spacing.xs,
    },
    now: {
      fontSize: FontSizes.xxxl,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
    },
    stat: {
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
    },
    chartPad: {
      //inset like the slider pill
      padding: Spacing.xs,
    },
    chart: {
      height: CHART_HEIGHT,
      //concentric with the group corners
      borderRadius: Radius.sm,
      overflow: "hidden",
    },
    infoGroup: {
      borderWidth: 0,
      flexDirection: "row",
      flexWrap: "wrap",
      paddingVertical: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxxl + Spacing.md,
    },
    part: {
      gap: Spacing.xs2,
    },
    label: {
      fontSize: FontSizes.body,
      fontFamily: Fonts.mono,
    },
    value: {
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
  });
