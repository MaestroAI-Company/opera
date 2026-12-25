import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Defs, LinearGradient, Mask, RadialGradient, Stop } from "react-native-svg";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { isSafeAppIcon } from "../../services/hub/appIdentity";
import { type IconSource } from "../ui/AppIcon";
import AppIcon from "../ui/AppIcon";
import desktopDeviceIcon from "../../../assets/icons/laptop2.svg";
import operaIcon from "../../../assets/icons/operaicon.svg";
import phoneDeviceIcon from "../../../assets/icons/phone2.svg";
import webDeviceIcon from "../../../assets/icons/world2.svg";
import { pressStyle } from "../ui/pressStyle";
import { vibrate } from "@/services/haptics";
import { useHomeEditing } from "./homeEditing";

//side of one square of the path
const PIXEL = 3;
const HUB_SIZE = 100;
const NODE_SIZE = 52;
const ICON_SIZE = 26;
const HUB_ICON_SIZE = 48;
const BASE_RADIUS = 110;
//room for a name beside the node
const LABEL_HEIGHT = 18;
const LABEL_WIDTH = 120;
//narrowest a name gets squeezed when the card is tight
const MIN_LABEL_WIDTH = 40;
//fragment mono advance, in em
const MONO_ADVANCE = 0.62;
//turn angles where a name offset is sampled, the native driver only interpolates
const LABEL_TURNS = Array.from({ length: 121 }, (_, i) => i * 3);
//one slow turn
const TURN_MS = 120000;
//extra reach around a node
const TAP_SLOP = 6;
//expanding outline waves around the hub
const RING_STROKE = 4;
const RING_MS = 9000;
const RING_COUNT = 2;
//static blur scales visually with transform from ~5px at hub to 15px at edge
const RING_BLUR = 15;
//room around the ring so blur never clips
const RING_BLUR_PAD = Math.ceil(RING_BLUR * 2.5);
//lighter light circling each wave
const RING_SPIN_MS = 7000;
//lighter side fades into the main color
const RING_HOT_STOPS = [
  { offset: 0, opacity: 1 },
  { offset: 0.5, opacity: 0.4 },
  { offset: 0.8, opacity: 0 },
];
//lighter side shines above the faint blurred ring
const RING_HOT_GAIN = 3;
//node entrance bounce and one-shot arrival light
const ENTER_MS = 160;
const FLASH_MS = 750;
const FLASH_STROKE = 6;
const FLASH_BLUR = 10;
const FLASH_PAD = Math.ceil(FLASH_BLUR * 2.5);
//gaussian sample points in sigma units
const BLUR_STOPS = [-2.5, -1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8, 2.5];

//devices already shown, a remount does not welcome them again
const seenNodes = new Set<string>();

export const HUB_DEVICE_ICONS: Record<string, IconSource> = {
  phone: phoneDeviceIcon,
  desktop: desktopDeviceIcon,
  web: webDeviceIcon,
};

//a device seen this recently counts as connected
const HUB_CONNECTED_WITHIN_S = 120;

export type OrbitDevice = {
  id: string;
  name: string;
  kind: string;
  lastSeen?: number;
  icon?: string | null;
};

export type OrbitNode = {
  key: string;
  name: string;
  icon: IconSource;
  appIcon?: string;
  //red and linked to the hub
  connected: boolean;
  onPress?: () => void;
};

//map paired devices to orbit nodes
export function hubDeviceNodes(
  devices: OrbitDevice[] | null | undefined,
  thisDeviceId: string | null,
  devicesAt: number,
  getOnPress?: (device: OrbitDevice) => (() => void) | undefined,
): OrbitNode[] {
  return (devices ?? []).map((device) => ({
    key: device.id,
    name: device.name,
    icon: HUB_DEVICE_ICONS[device.kind] ?? operaIcon,
    appIcon: isSafeAppIcon(device.icon) ? device.icon : undefined,
    connected:
      device.id === thisDeviceId ||
      (!!device.lastSeen && devicesAt - device.lastSeen <= HUB_CONNECTED_WITHIN_S),
    onPress: getOnPress?.(device),
  }));
}

type HubOrbitProps = {
  hubIcon: IconSource;
  nodes: OrbitNode[];
  onHubPress?: () => void;
  //turns only while shown
  active?: boolean;
  //no path drawn under the devices
  bareHub?: boolean;
  //circles leaving the hub or coming back to it
  ripple?: "out" | "in";
  //devices shown once skip the entrance when the orbit mounts again
  remember?: boolean;
};

type RipplesProps = {
  //hub diameter where the ring meets the center
  from: number;
  //outer diameter where the ring fades out or starts
  maxSize: number;
  active: boolean;
  //same waves played backward toward the hub
  inward: boolean;
};

type BlurredRingProps = {
  size: number;
  stroke: number;
  blur: number;
  pad: number;
  color: string;
  //second color on one side, turned by the parent
  hotColor?: string;
};

//svg radial gradient ring so blur works on ios too
function BlurredRing({ size, stroke, blur, pad, color, hotColor }: BlurredRingProps) {
  const gradId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hotId = `${gradId}hot`;
  const frame = size + pad * 2;
  const rMax = frame / 2;
  const rMid = size / 2 - stroke / 2;
  //effective sigma and peak of a stroke convolved with gaussian blur
  const sigma = Math.hypot(blur, stroke / Math.sqrt(12));
  const peak = Math.min(1, stroke / (Math.sqrt(2 * Math.PI) * sigma));
  const ringStops = (stopColor: string, gain = 1) =>
    BLUR_STOPS.map((z, i) => {
      const offset = Math.max(0, Math.min(1, (rMid + z * sigma) / rMax));
      const opacity = i === 0 || i === BLUR_STOPS.length - 1 ? 0 : Math.min(1, gain * peak) * Math.exp(-(z * z) / 2);
      return <Stop key={i} offset={`${(offset * 100).toFixed(2)}%`} stopColor={stopColor} stopOpacity={opacity} />;
    });

  return (
    <Svg width={frame} height={frame} viewBox={`0 0 ${frame} ${frame}`}>
      <Defs>
        <RadialGradient id={gradId} cx="50%" cy="50%" r="50%">
          {ringStops(color)}
        </RadialGradient>
        {hotColor && (
          <>
            <RadialGradient id={`${hotId}Ring`} cx="50%" cy="50%" r="50%">
              {ringStops(hotColor, RING_HOT_GAIN)}
            </RadialGradient>
            <LinearGradient id={`${hotId}Side`} x1="0%" y1="0%" x2="100%" y2="0%">
              {/* mask luminance not a theme color */}
              {RING_HOT_STOPS.map((s) => <Stop key={s.offset} offset={s.offset} stopColor="white" stopOpacity={s.opacity} />)}
            </LinearGradient>
            <Mask id={`${hotId}Mask`} maskUnits="userSpaceOnUse" x={0} y={0} width={frame} height={frame}>
              <Circle cx={rMax} cy={rMax} r={rMax} fill={`url(#${hotId}Side)`} />
            </Mask>
          </>
        )}
      </Defs>
      <Circle cx={rMax} cy={rMax} r={rMax} fill={`url(#${gradId})`} />
      {hotColor && <Circle cx={rMax} cy={rMax} r={rMax} fill={`url(#${hotId}Ring)`} mask={`url(#${hotId}Mask)`} />}
    </Svg>
  );
}

//blurred outline waves pulsing around the hub
function Ripples({ from, maxSize, active, inward }: RipplesProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const clock = useAnimatedValue(0);
  const spin = useAnimatedValue(0);

  useEffect(() => {
    if (!active) {
      clock.setValue(0);
      return;
    }
    const useNativeDriver = Platform.OS !== "web";
    const loop = Animated.parallel([
      Animated.loop(Animated.timing(clock, { toValue: 1, duration: RING_MS, easing: Easing.linear, useNativeDriver })),
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: RING_SPIN_MS, easing: Easing.linear, useNativeDriver })),
    ]);
    loop.start();
    return () => loop.stop();
  }, [active, clock, spin]);

  const minScale = from / maxSize;
  const rings = useMemo(
    () =>
      Array.from({ length: RING_COUNT }, (_, k) => {
        //each wave starts a share of a loop later
        const shift = k / RING_COUNT;
        const outward = shift
          ? clock.interpolate({
              inputRange: [0, 1 - shift, 1 - shift + 0.0001, 1],
              outputRange: [shift, 1, 0, shift],
            })
          : clock;
        const progress = inward ? Animated.subtract(1, outward) : outward;
        //each wave carries its light from its own angle
        const start = shift * 360;
        return {
          opacity: progress.interpolate({
            inputRange: [0, 0.08, 0.35, 1],
            outputRange: [0, 1, 0.85, 0],
          }),
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [minScale, 1],
                easing: Easing.out(Easing.quad),
              }),
            },
            { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: [`${start}deg`, `${start + 360}deg`] }) },
          ],
        };
      }),
    [clock, spin, inward, minScale],
  );

  if (!active) return null;

  const frameSize = maxSize + RING_BLUR_PAD * 2;
  return (
    <View
      style={[
        styles.ripples,
        { width: frameSize, height: frameSize, marginLeft: -frameSize / 2, marginTop: -frameSize / 2 },
      ]}
      pointerEvents="none"
    >
      {rings.map((animStyle, k) => (
        <Animated.View key={k} style={[styles.rippleFrame, animStyle]}>
          <BlurredRing size={maxSize} stroke={RING_STROKE} blur={RING_BLUR} pad={RING_BLUR_PAD} color={Colors.primary} hotColor={Colors.primaryGlow} />
        </Animated.View>
      ))}
    </View>
  );
}

type OrbitLabelProps = {
  name: string;
  //slot of the device on the ring
  angle: number;
  turn: Animated.Value;
  nodeSize: number;
  gap: number;
  //width the name takes
  width: number;
  maxWidth: number;
  fontSize: number;
  idle: boolean;
  opacity: Animated.Value;
};

//nearest the name box sits along the way out without touching the device
function reachOut(a: number, halfW: number, halfH: number, clear: number) {
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  let lo = 0;
  let hi = clear + halfW + halfH;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const dist = Math.hypot(Math.max(Math.abs(mid * ux) - halfW, 0), Math.max(Math.abs(mid * uy) - halfH, 0));
    if (dist < clear) lo = mid;
    else hi = mid;
  }
  return hi;
}

//the name stays on the far side of its device, away from the hub
function OrbitLabel({ name, angle, turn, nodeSize, gap, width, maxWidth, fontSize, idle, opacity }: OrbitLabelProps) {
  const styles = useThemedStyles(makeStyles);
  //upright frame of the device, the hub is behind it whatever the turn
  const offset = useMemo(() => {
    const x: number[] = [];
    const y: number[] = [];
    for (const t of LABEL_TURNS) {
      const a = ((angle + t) * Math.PI) / 180;
      const reach = reachOut(a, width / 2, LABEL_HEIGHT / 2, nodeSize / 2 + gap);
      x.push(reach * Math.sin(a));
      y.push(-reach * Math.cos(a));
    }
    return {
      x: turn.interpolate({ inputRange: LABEL_TURNS, outputRange: x }),
      y: turn.interpolate({ inputRange: LABEL_TURNS, outputRange: y }),
    };
  }, [angle, turn, nodeSize, gap, width]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.labelBox,
        { left: (nodeSize - LABEL_WIDTH) / 2, top: (nodeSize - LABEL_HEIGHT) / 2, opacity, transform: [{ translateX: offset.x }, { translateY: offset.y }] },
      ]}
    >
      <Text style={[styles.label, { maxWidth, fontSize }, idle && styles.labelIdle]} numberOfLines={1}>
        {name}
      </Text>
    </Animated.View>
  );
}

type OrbitItemProps = {
  node: OrbitNode;
  angle: number;
  radius: number;
  nearRadius: number;
  nodeSize: number;
  scale: number;
  turn: Animated.Value;
  upright: Animated.AnimatedInterpolation<string>;
  pressed: boolean;
  nameWidth: number;
  nameRoom: number;
  labelFont: number;
  gap: number;
  active: boolean;
  //already welcomed, it appears in place
  known: boolean;
};

//single device node with subtle bounce entrance and one-shot light burst
function OrbitItem({
  node,
  angle,
  radius,
  nearRadius,
  nodeSize,
  scale,
  turn,
  upright,
  pressed,
  nameWidth,
  nameRoom,
  labelFont,
  gap,
  active,
  known,
}: OrbitItemProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const enterScale = useAnimatedValue(known ? 1 : 0.15);
  const enterOpacity = useAnimatedValue(known ? 1 : 0);
  const flash = useAnimatedValue(0);
  const started = useRef(known);
  const [flashDone, setFlashDone] = useState(known);

  //play entrance bounce and light burst once when first shown
  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    const useNativeDriver = Platform.OS !== "web";
    Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: ENTER_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver,
      }),
      Animated.spring(enterScale, {
        toValue: 1,
        bounciness: 7,
        speed: 12,
        useNativeDriver,
      }),
      Animated.timing(flash, {
        toValue: 1,
        duration: FLASH_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      }),
    ]).start(({ finished }) => {
      if (finished) setFlashDone(true);
    });
  }, [active, enterOpacity, enterScale, flash]);

  const flashSize = nodeSize * 2.6;
  const flashFrame = flashSize + FLASH_PAD * 2;

  return (
    <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${angle}deg` }] }]} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.node,
          {
            left: radius - nodeSize / 2,
            top: (node.connected ? radius - nearRadius : 0) - nodeSize / 2,
            width: nodeSize,
            height: nodeSize,
            transform: [{ rotate: `${-angle}deg` }, { rotate: upright }],
          },
        ]}
        pointerEvents="box-none"
      >
        {!flashDone && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.nodeFlashFrame,
              {
                width: flashFrame,
                height: flashFrame,
                left: (nodeSize - flashFrame) / 2,
                top: (nodeSize - flashFrame) / 2,
                opacity: flash.interpolate({
                  inputRange: [0, 0.15, 1],
                  outputRange: [0, 0.85, 0],
                }),
                transform: [
                  {
                    scale: flash.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.35, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <BlurredRing size={flashSize} stroke={FLASH_STROKE} blur={FLASH_BLUR} pad={FLASH_PAD} color={Colors.primary} />
          </Animated.View>
        )}
        <Animated.View style={{ opacity: enterOpacity, transform: [{ scale: enterScale }] }}>
          <View
            style={pressStyle(
              [
                styles.circle,
                styles.nodeCircle,
                { width: nodeSize, height: nodeSize, borderRadius: nodeSize / 2 },
                node.appIcon
                  ? styles.nodeAppIcon
                  : node.connected && styles.nodeConnected,
              ],
              node.connected && !node.appIcon ? "primary" : "surface",
            )({ pressed, hovered: false })}
          >
            {node.appIcon ? (
              <Image
                source={{ uri: node.appIcon }}
                style={{ width: ICON_SIZE, height: ICON_SIZE, borderRadius: Radius.sm }}
                resizeMode="contain"
              />
            ) : (
              <AppIcon
                source={node.icon}
                style={{ width: ICON_SIZE * scale, height: ICON_SIZE * scale }}
                tintColor={node.connected ? Colors.textOnPrimary : Colors.textPrimary}
              />
            )}
          </View>
        </Animated.View>
        <OrbitLabel
          name={node.name}
          angle={angle}
          turn={turn}
          nodeSize={nodeSize}
          gap={gap}
          width={nameWidth}
          maxWidth={nameRoom}
          fontSize={labelFont}
          idle={!node.connected}
          opacity={enterOpacity}
        />
      </Animated.View>
    </View>
  );
}

//the hub at the center, its devices turning around it
export default function HubOrbit({ hubIcon, nodes, onHubPress, active = true, bareHub = false, ripple, remember = false }: HubOrbitProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const turn = useAnimatedValue(0);
  const angleRef = useRef(0);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const pressedNode = useRef<OrbitNode | undefined>(undefined);
  //room the card gives, a name can't leave it
  const { width: windowWidth } = useWindowDimensions();
  const [avail, setAvail] = useState(windowWidth);

  //the ring turns natively, keep its angle for taps
  useEffect(() => {
    const id = turn.addListener(({ value }) => {
      angleRef.current = value;
    });
    return () => turn.removeListener(id);
  }, [turn]);

  //a device gone while the others stay is new when it comes back
  const shownKeys = useRef<string[]>([]);
  useEffect(() => {
    if (!remember || !active || !nodes.length) return;
    const keys = nodes.map((node) => node.key);
    shownKeys.current.forEach((key) => {
      if (!keys.includes(key)) seenNodes.delete(key);
    });
    keys.forEach((key) => seenNodes.add(key));
    shownKeys.current = keys;
  }, [remember, active, nodes]);

  //still while the home is edited, the drag has the frames
  const editing = useHomeEditing();

  useEffect(() => {
    if (!active || editing) return;
    const useNativeDriver = Platform.OS !== "web";
    let loop: Animated.CompositeAnimation | undefined;
    //a pause keeps the angle, the turn resumes from it
    const rest = Animated.timing(turn, {
      toValue: 360,
      duration: TURN_MS * (1 - angleRef.current / 360),
      easing: Easing.linear,
      useNativeDriver,
    });
    rest.start(({ finished }) => {
      if (!finished) return;
      turn.setValue(0);
      loop = Animated.loop(
        Animated.timing(turn, {
          toValue: 360,
          duration: TURN_MS,
          easing: Easing.linear,
          useNativeDriver,
        }),
      );
      loop.start();
    });
    return () => {
      rest.stop();
      loop?.stop();
    };
  }, [active, editing, turn]);

  //more devices need a wider ring
  const baseRadius = Math.max(BASE_RADIUS, (nodes.length * (NODE_SIZE + Spacing.xl2)) / (2 * Math.PI));
  const baseSide = 2 * (baseRadius + NODE_SIZE / 2 + LABEL_HEIGHT + Spacing.sm);
  const side = baseSide;
  const scale = 1;
  const radius = baseRadius * scale;
  const nodeSize = NODE_SIZE * scale;
  const hubSize = HUB_SIZE * scale;
  const pixelSize = Math.max(PIXEL, Math.round(PIXEL * scale));
  const stageHeight = side;
  //connected devices touch the hub
  const nearRadius = hubSize / 2 + nodeSize / 2;
  const orbitAngle = turn.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] });
  //names and icons stay upright while the ring turns
  const upright = turn.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "-360deg"] });
  const labelFont = FontSizes.label * scale;
  const gap = Spacing.sm;
  //a name pointing sideways reaches out, so it is cut to what the card leaves
  const nameRoom = Math.min(LABEL_WIDTH, Math.max(MIN_LABEL_WIDTH, avail / 2 - radius - nodeSize / 2 - gap));
  const nameWidths = nodes.map((node) => Math.min(nameRoom, node.name.length * MONO_ADVANCE * labelFont));
  const stageWidth = 2 * (radius + nodeSize / 2 + gap + Math.max(LABEL_HEIGHT, ...nameWidths));

  //the node under a tap, from the ring angle at that moment
  const findNode = (x: number, y: number) => {
    const cx = stageWidth / 2;
    const cy = stageHeight / 2;
    let hit: OrbitNode | undefined;
    let best = nodeSize / 2 + TAP_SLOP;
    nodes.forEach((node, index) => {
      if (!node.onPress) return;
      const a = ((index * 360) / nodes.length + angleRef.current) * (Math.PI / 180);
      const d = node.connected ? nearRadius : radius;
      const dist = Math.hypot(x - (cx + d * Math.sin(a)), y - (cy - d * Math.cos(a)));
      if (dist < best) {
        best = dist;
        hit = node;
      }
    });
    return hit;
  };

  //whole pixels keep the squares crisp
  const count = Math.round((2 * Math.PI * radius) / (pixelSize * 3));
  const pixels = Array.from({ length: count }, (_, i) => {
    const a = (i * 2 * Math.PI) / count;
    return {
      left: Math.round(radius + radius * Math.sin(a) - pixelSize / 2),
      top: Math.round(radius - radius * Math.cos(a) - pixelSize / 2),
    };
  });

  return (
    <View style={styles.fit} onLayout={(e) => setAvail(e.nativeEvent.layout.width)}>
      <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
        {ripple && (
          <View style={[styles.rippleCenter, { left: stageWidth / 2, top: stageHeight / 2 }]} pointerEvents="none">
            <Ripples from={hubSize} maxSize={2 * radius + 80} active={active && !editing} inward={ripple === "in"} />
          </View>
        )}
        {/* path of the devices, still so the squares stay upright */}
        {!bareHub && (
          <View style={[styles.path, { width: 2 * radius, height: 2 * radius, top: stageHeight / 2 - radius }]} pointerEvents="none">
            {pixels.map((pixel, i) => (
              <View key={i} style={[styles.pixel, { width: pixelSize, height: pixelSize }, pixel]} />
            ))}
          </View>
        )}
        <Animated.View
          pointerEvents="none"
          style={{
            width: 2 * radius,
            height: 2 * radius,
            marginTop: stageHeight / 2 - radius,
            transform: [{ rotate: orbitAngle }],
          }}
        >
          {nodes.map((node, index) => (
            <OrbitItem
              key={node.key}
              node={node}
              angle={(index * 360) / nodes.length}
              radius={radius}
              nearRadius={nearRadius}
              nodeSize={nodeSize}
              scale={scale}
              turn={turn}
              upright={upright}
              pressed={pressedKey === node.key && !!node.onPress}
              nameWidth={nameWidths[index]}
              nameRoom={nameRoom}
              labelFont={labelFont}
              gap={gap}
              active={active}
              known={remember && seenNodes.has(node.key)}
            />
          ))}
        </Animated.View>
  
        {/* taps resolved here, above the moving ring */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPressIn={(e) => {
            pressedNode.current = findNode(e.nativeEvent.locationX, e.nativeEvent.locationY);
            setPressedKey(pressedNode.current?.key ?? null);
          }}
          onPressOut={() => setPressedKey(null)}
          onPress={() => {
            //web clicks carry no position, so reuse the node found at press start
            const node = pressedNode.current;
            pressedNode.current = undefined;
            if (!node) return;
            vibrate(8);
            node.onPress?.();
          }}
        />
  
        {/* above the devices */}
        <View style={[styles.hubWrap, { top: (stageHeight - hubSize) / 2 }]} pointerEvents="box-none">
          <Pressable
            disabled={!onHubPress}
            style={pressStyle([styles.circle, styles.hub, { width: hubSize, height: hubSize, borderRadius: hubSize / 2 }], "primary")}
            onPress={() => {
              vibrate(8);
              onHubPress?.();
            }}
          >
            <AppIcon source={hubIcon} style={{ width: HUB_ICON_SIZE * scale, height: HUB_ICON_SIZE * scale }} tintColor={Colors.textOnPrimary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    fit: {
      alignSelf: "stretch",
      alignItems: "center",
    },
    stage: {
      alignSelf: "center",
      alignItems: "center",
    },
    hubWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "center",
    },
    circle: {
      alignItems: "center",
      justifyContent: "center",
    },
    path: {
      position: "absolute",
      alignSelf: "center",
    },
    rippleCenter: {
      position: "absolute",
    },
    ripples: {
      alignItems: "center",
      justifyContent: "center",
    },
    rippleFrame: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: "center",
      justifyContent: "center",
    },
    pixel: {
      position: "absolute",
      width: PIXEL,
      height: PIXEL,
      backgroundColor: Colors.border,
    },
    hub: {
      width: HUB_SIZE,
      height: HUB_SIZE,
      borderRadius: HUB_SIZE / 2,
      backgroundColor: Colors.primary,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
    },
    hubIcon: {
      width: HUB_ICON_SIZE,
      height: HUB_ICON_SIZE,
    },
    node: {
      position: "absolute",
      top: -NODE_SIZE / 2,
      width: NODE_SIZE,
      height: NODE_SIZE,
    },
    nodeFlashFrame: {
      position: "absolute",
      alignItems: "center",
      justifyContent: "center",
    },
    nodeCircle: {
      width: NODE_SIZE,
      height: NODE_SIZE,
      borderRadius: NODE_SIZE / 2,
    },
    nodeConnected: {
      backgroundColor: Colors.primary,
    },
    nodeAppIcon: {
      backgroundColor: Colors.surface,
      borderWidth: 2,
      borderColor: Colors.border,
    },
    nodeIcon: {
      width: ICON_SIZE,
      height: ICON_SIZE,
    },
    labelBox: {
      position: "absolute",
      width: LABEL_WIDTH,
      height: LABEL_HEIGHT,
      alignItems: "center",
      justifyContent: "center",
    },
    label: {
      //web caps text at its parent width
      maxWidth: LABEL_WIDTH,
      textAlign: "center",
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
      color: Colors.textPrimary,
    },
    labelIdle: {
      color: Colors.textSecondary,
    },
  });
