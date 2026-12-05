import { useId, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { ClipPath, Defs, Line, Path } from "react-native-svg";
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
  const [width, setWidth] = useState(0);
  //svg ids reject the colons of useId
  const clipId = `area${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const step = width / (CHART_POINTS - 1);
  //half the stroke stays inside the frame
  const usable = CHART_HEIGHT - LINE_WIDTH * 2;
  //highest sample seen, never shrinks
  const peak = useRef(1);
  peak.current = Math.max(peak.current, ...series.samples);
  //headroom keeps a flat line off the top edge
  const top = series.max ?? peak.current * 1.25;
  const last = series.samples.length - 1;
  const xOf = (i: number) => width - (last - i) * step;
  const yOf = (sample: number) =>
    LINE_WIDTH + usable * (1 - Math.min(1, Math.max(0, sample / top)));
  const pointsOf = (values: number[]) =>
    values.map((sample, i) => [xOf(i), yOf(sample)]);
  //smooth curve through the points
  const curveFrom = (pts: number[][]) =>
    pts
      .slice(1)
      .map(([x, y], i) => {
        const [px, py] = pts[i];
        const mid = (px + x) / 2;
        return `C${mid},${py} ${mid},${y} ${x},${y}`;
      })
      .join(" ");
  const curveOf = (values: number[]) => {
    const pts = pointsOf(values);
    return pts.length ? `M${pts[0]} ${curveFrom(pts)}` : "";
  };
  const curve = curveOf(series.samples);

  //parts stack bottom to top
  const stacked =
    parts?.every((part) => part.samples?.length === series.samples.length) &&
    series.samples.length > 1
      ? parts.reduce<number[][]>((layers, part) => {
          const below = layers[layers.length - 1];
          layers.push(
            part.samples!.map((sample, i) => sample + (below?.[i] ?? 0)),
          );
          return layers;
        }, [])
      : null;
  //the area of a band, between its curve and the one below
  const bandOf = (k: number) => {
    const upper = curveOf(stacked![k]);
    if (k === 0)
      return `${upper} L${xOf(last)},${CHART_HEIGHT} L${xOf(0)},${CHART_HEIGHT} Z`;
    //walks back along the lower curve
    const lower = pointsOf(stacked![k - 1]).reverse();
    return `${upper} L${lower[0]} ${curveFrom(lower)} Z`;
  };

  //whole lit area, under the top curve
  const area = `${stacked ? curveOf(stacked[stacked.length - 1]) : curve} L${xOf(last)},${CHART_HEIGHT} L${xOf(0)},${CHART_HEIGHT} Z`;
  //browsers keep a stale clip when only its path changes
  const shape = useRef({ area, version: 0 });
  if (shape.current.area !== area)
    shape.current = { area, version: shape.current.version + 1 };
  const areaClip = `${clipId}v${shape.current.version}`;

  //a part keeps its tint whatever its rank
  const tintOf = (part: ChartPart) => ({
    backgroundColor: Colors.primary,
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
                {last > 0 &&
                  stacked?.map((_, k) => (
                    <Path
                      key={k}
                      d={bandOf(k)}
                      fill={Colors.primary}
                      fillOpacity={PART_OPACITIES[k % PART_OPACITIES.length]}
                    />
                  ))}
                {last > 0 && !stacked && (
                  <Path d={area} fill={Colors.primary} />
                )}
                {last > 0 && (
                  <>
                    <Defs>
                      <ClipPath key={areaClip} id={areaClip}>
                        <Path d={area} />
                      </ClipPath>
                    </Defs>
                    {/*clipped double stroke keeps the outline inside*/}
                    <Path
                      d={area}
                      fill="none"
                      stroke={Colors.borderOnPrimary}
                      strokeWidth={LINE_WIDTH * 2}
                      strokeLinejoin="round"
                      clipPath={`url(#${areaClip})`}
                    />
                  </>
                )}
              </Svg>
            )}
          </View>
        </View>
      </Group>
      {ranked && total > 0 && (
        <Group style={styles.infoGroup}>
          {ranked.map((part) => (
            <View key={part.label} style={styles.row}>
              <View style={[styles.swatch, tintOf(part)]} />
              <Text style={[styles.label, styles.grow]} numberOfLines={1}>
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
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.lg2,
    },
    grow: {
      flex: 1,
    },
    label: {
      fontSize: FontSizes.body,
      fontFamily: Fonts.mono,
      color: Colors.textPrimary,
    },
    value: {
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
    swatch: {
      width: Spacing.lg2,
      height: Spacing.lg2,
      borderRadius: Radius.sm,
      borderWidth: LINE_WIDTH,
      borderColor: Colors.border,
    },
  });
