import { View } from "react-native";
import Animated, {
  css,
  steps,
  type CSSAnimationKeyframes,
} from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import HelpAnimationFrame, {
  CANVAS_W,
  ChatTopBar,
  cursorAt,
  cursorBase,
  cursorDown,
} from "./HelpAnimationFrame";

const W = CANVAS_W;
const SHEET_TOP = 22;
const SHEET_H = 202;
const DROP = 210;
const SEGMENT_SHIFT = 138;
//lateral slide between methods
const SLIDE = 0.4;

type Method = "orbit" | "qr" | "code";

//seconds from the moment the scene is in place
type Plan = {
  start: number;
  length: number;
  pill: number;
  up: number;
  node: number;
  //node in the orbit, or the manual row
  pageTap: number;
  codeTap?: number;
  typeStart?: number;
  pairTap?: number;
  qrIn?: number;
  scanned?: number;
  modal?: [number, number];
  found: number;
  link: number;
  swap: number;
  profileTap: number;
  dots?: number;
  name?: number;
  pass?: number;
  confirm?: number;
  done: number;
  home: number;
};

const PLANS: Record<Method, Plan> = {
  orbit: {
    start: 0,
    length: 8.4,
    pill: 0.6,
    up: 0.7,
    node: 1.3,
    pageTap: 2,
    found: 2.1,
    link: 3,
    swap: 3.1,
    profileTap: 4.2,
    dots: 4.8,
    done: 6.1,
    home: 6.5,
  },
  qr: {
    start: 8.8,
    length: 10.2,
    pill: 0.6,
    up: 0.7,
    node: 1.3,
    pageTap: 1.9,
    qrIn: 2.4,
    scanned: 3.1,
    modal: [3.2, 4],
    found: 4,
    link: 4.8,
    swap: 4.9,
    profileTap: 6,
    dots: 6.6,
    done: 7.9,
    home: 8.3,
  },
  code: {
    start: 19.4,
    length: 12.4,
    pill: 0.6,
    up: 0.7,
    node: 1.3,
    pageTap: 1.9,
    codeTap: 2.8,
    typeStart: 3.1,
    pairTap: 4.7,
    modal: [4.8, 5.6],
    found: 5.6,
    link: 6.4,
    swap: 6.5,
    profileTap: 7.6,
    name: 8.1,
    pass: 8.7,
    confirm: 9.2,
    done: 10.1,
    home: 10.5,
  },
};
const LOOP = PLANS.code.start + PLANS.code.length + SLIDE;

const pct = (seconds: number) => `${+((seconds / LOOP) * 100).toFixed(3)}%`;
const frames = (stops: [string, object][]) =>
  Object.fromEntries(stops) as CSSAnimationKeyframes;
const loop = {
  animationDuration: `${LOOP}s`,
  animationIterationCount: "infinite",
  animationTimingFunction: "ease-in-out",
} as const;

const PILL: [number, number] = [168, 146];
const BOTTOM: [number, number] = [168, 196];
const NODE: [number, number] = [238, 98];
const CODE_TAB: [number, number] = [254, 47];
const PROFILE_CARD: [number, number] = [112, 103];
const CREATE_ROW: [number, number] = [168, 162];
const DONE_BUTTON: [number, number] = [168, 202];
const REST: [number, number] = [250, 200];
const PARK: [number, number] = [290, 140];

type CursorStop = [number, number, number, "up" | "down" | "off"];
const tap = (at: number, [x, y]: [number, number]): CursorStop[] => [
  [at - 0.12, x, y, "up"],
  [at, x, y, "down"],
  [at + 0.15, x, y, "up"],
];
const park = (at: number): CursorStop[] => [
  [at, ...PARK, "up"],
  [at + 0.2, ...PARK, "off"],
];
const hidden = (at: number, [x, y]: [number, number]): CursorStop => [
  at,
  x,
  y,
  "off",
];

//keyframes of one scene, in its own seconds
const sceneTracks = (method: Method) => {
  const plan = PLANS[method];
  const last = method === "code";
  //contents go back while the scene is off screen
  const resetAt = plan.length + SLIDE + 0.03;
  const track = (stops: [number, object][]) => {
    const first = stops[0][1];
    const final = stops[stops.length - 1][1];
    const tail: [string, object][] = last
      ? [["100%", final]]
      : [
          [pct(plan.start + resetAt), final],
          [pct(plan.start + resetAt + 0.04), first],
          ["100%", first],
        ];
    return frames([
      ["0%", first],
      ...stops.map(([at, value]): [string, object] => [
        pct(plan.start + at),
        value,
      ]),
      ...tail,
    ]);
  };
  const opacity = (stops: [number, number][]) =>
    track(stops.map(([at, value]) => [at, { opacity: value }]));
  const x = (stops: [number, number][]) =>
    track(
      stops.map(([at, value]) => [at, { transform: [{ translateX: value }] }]),
    );
  const y = (stops: [number, number][]) =>
    track(
      stops.map(([at, value]) => [at, { transform: [{ translateY: value }] }]),
    );
  const taps = (at: number) =>
    track([
      [at - 0.1, { transform: [{ scale: 1 }] }],
      [at, { transform: [{ scale: 0.94 }] }],
      [at + 0.15, { transform: [{ scale: 1 }] }],
    ]);
  const appear = (at: number) =>
    opacity([
      [at, 0],
      [at + 0.05, 1],
    ]);
  const cursor = (stops: CursorStop[]) =>
    track(
      stops.map(([at, cx, cy, state]) => [
        at,
        state === "down"
          ? cursorDown(cx, cy)
          : cursorAt(cx, cy, 1, state === "off" ? 0 : 0.3),
      ]),
    );
  return { plan, track, opacity, x, y, taps, appear, cursor };
};

//in from the right, out to the left
const sceneSlide = (method: Method) => {
  const { start, length } = PLANS[method];
  const at = (value: number) => ({ transform: [{ translateX: value }] });
  if (method === "orbit")
    return frames([
      ["0%", { ...at(0), opacity: 1 }],
      [pct(length), { ...at(0), opacity: 1 }],
      [pct(length + SLIDE), { ...at(-W), opacity: 1 }],
      //back to the right while hidden
      [pct(length + SLIDE + 0.01), { ...at(-W), opacity: 0 }],
      [pct(length + SLIDE + 0.02), { ...at(W), opacity: 0 }],
      [pct(length + SLIDE + 0.03), { ...at(W), opacity: 1 }],
      [pct(LOOP - SLIDE), { ...at(W), opacity: 1 }],
      ["100%", { ...at(0), opacity: 1 }],
    ]);
  return frames([
    ["0%", at(W)],
    [pct(start - SLIDE), at(W)],
    [pct(start), at(0)],
    [pct(start + length), at(0)],
    [pct(start + length + SLIDE), at(-W)],
    ["100%", at(-W)],
  ]);
};

const makeSceneStyles = (method: Method) => (Colors: ThemeColors) => {
  const s = sceneTracks(method);
  const p = s.plan;
  const pushAt = p.pageTap + 0.1;
  const closeAt = p.done + 0.2;
  const codeTap = p.codeTap ?? 0;
  const typeStart = p.typeStart ?? 0;
  const [modalIn, modalOut] = p.modal ?? [0, 0];
  const anim = (animationName: CSSAnimationKeyframes) => ({
    ...loop,
    animationName,
  });
  const dots = (from: number, gap: number) =>
    [0, 1, 2, 3, 4].map((i) => anim(s.appear(from + i * gap)));
  const unlock = dots(p.dots ?? 0, 0.12);
  const pass = dots(p.pass ?? 0, 0.08);
  const confirm = dots(p.confirm ?? 0, 0.08);
  const chars = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    anim(s.appear(typeStart + i * 0.125)),
  );
  const middleTaps: CursorStop[] =
    method === "orbit"
      ? [...tap(p.pageTap, NODE), ...tap(p.link, BOTTOM)]
      : method === "qr"
        ? [
            ...tap(p.pageTap, BOTTOM),
            ...park(p.pageTap + 0.4),
            hidden(p.link - 0.4, BOTTOM),
            ...tap(p.link, BOTTOM),
          ]
        : [
            ...tap(p.pageTap, BOTTOM),
            ...tap(codeTap, CODE_TAB),
            ...park(codeTap + 0.25),
            hidden(p.pairTap! - 0.4, BOTTOM),
            ...tap(p.pairTap!, BOTTOM),
            hidden(p.pairTap! + 0.3, BOTTOM),
            hidden(p.link - 0.4, BOTTOM),
            ...tap(p.link, BOTTOM),
          ];

  return css.create({
    scene: anim(sceneSlide(method)),
    pillPress: anim(s.taps(p.pill)),
    welcomeOn: anim(
      s.opacity([
        [p.home, 1],
        [p.home + 0.2, 0],
      ]),
    ),
    homeOn: anim(
      s.opacity([
        [p.home, 0],
        [p.home + 0.2, 1],
      ]),
    ),
    homeNodeIn: anim(
      s.track([
        [p.home + 0.3, { opacity: 0, transform: [{ scale: 0.4 }] }],
        [p.home + 0.5, { opacity: 1, transform: [{ scale: 1.1 }] }],
        [p.home + 0.6, { opacity: 1, transform: [{ scale: 1 }] }],
      ]),
    ),
    scrimOn: anim(
      s.opacity([
        [p.up, 0],
        [p.up + 0.3, 1],
        [closeAt, 1],
        [closeAt + 0.4, 0],
      ]),
    ),
    pairSheet: anim(
      s.y([
        [p.up, DROP],
        [p.up + 0.4, 0],
        [p.swap, 0],
        [p.swap + 0.4, DROP],
      ]),
    ),
    profileSheet: anim(
      s.y([
        [p.swap + 0.1, DROP],
        [p.swap + 0.5, 0],
        [closeAt, 0],
        [closeAt + 0.4, DROP],
      ]),
    ),
    orbitPage: anim(
      s.x([
        [pushAt, 0],
        [pushAt + 0.3, -W],
      ]),
    ),
    nodeIn: anim(
      s.opacity([
        [p.node, 0],
        [p.node + 0.2, 1],
      ]),
    ),
    pageTapPress: anim(s.taps(p.pageTap)),
    manualPage: anim(
      s.x([
        [pushAt, W],
        [pushAt + 0.3, 0],
      ]),
    ),
    //found replaces the manual content
    manualFade: anim(
      s.opacity([
        [p.found, 1],
        [p.found + 0.2, 0],
      ]),
    ),
    foundPage:
      method === "orbit"
        ? anim(
            s.x([
              [pushAt, W],
              [pushAt + 0.3, 0],
            ]),
          )
        : anim(
            s.opacity([
              [p.found, 0],
              [p.found + 0.2, 1],
            ]),
          ),
    segmentSlide: anim(
      s.x([
        [codeTap, 0],
        [codeTap + 0.2, SEGMENT_SHIFT],
      ]),
    ),
    cameraOff: anim(
      s.opacity([
        [codeTap, 1],
        [codeTap + 0.2, 0],
      ]),
    ),
    codeOn: anim(
      s.opacity([
        [codeTap, 0],
        [codeTap + 0.2, 1],
      ]),
    ),
    //the code slides into view
    qrIn: anim(
      s.y([
        [p.qrIn ?? 0, 90],
        [(p.qrIn ?? 0) + 0.6, 0],
      ]),
    ),
    //corners lock red once read
    cornerLock: anim(
      s.track([
        [p.scanned ?? 0, { borderColor: Colors.whiteSoft }],
        [(p.scanned ?? 0) + 0.1, { borderColor: Colors.primary }],
      ]),
    ),
    char0: chars[0],
    char1: chars[1],
    char2: chars[2],
    char3: chars[3],
    char4: chars[4],
    char5: chars[5],
    char6: chars[6],
    char7: chars[7],
    //pair stays dim until a full code
    pairReady: anim(
      s.opacity([
        [typeStart + 1, 0.45],
        [typeStart + 1.05, 1],
      ]),
    ),
    pairPress: anim(s.taps(p.pairTap ?? 0)),
    modalOn: anim(
      s.opacity([
        [modalIn, 0],
        [modalIn + 0.2, 1],
        [modalOut, 1],
        [modalOut + 0.2, 0],
      ]),
    ),
    linkPress: anim(s.taps(p.link)),
    pickPage: anim(
      s.x([
        [p.profileTap + 0.1, 0],
        [p.profileTap + 0.4, -W],
      ]),
    ),
    nextPage: anim(
      s.x([
        [p.profileTap + 0.1, W],
        [p.profileTap + 0.4, 0],
      ]),
    ),
    profilePress: anim(s.taps(p.profileTap)),
    unlock0: unlock[0],
    unlock1: unlock[1],
    unlock2: unlock[2],
    unlock3: unlock[3],
    unlock4: unlock[4],
    //keystrokes land one block at a time
    nameTyping: anim(
      s.track([
        [
          p.name ?? 0,
          { width: 0, animationTimingFunction: steps(6, "jump-start") },
        ],
        [(p.name ?? 0) + 0.5, { width: 60 }],
      ]),
    ),
    pass0: pass[0],
    pass1: pass[1],
    pass2: pass[2],
    pass3: pass[3],
    pass4: pass[4],
    confirm0: confirm[0],
    confirm1: confirm[1],
    confirm2: confirm[2],
    confirm3: confirm[3],
    confirm4: confirm[4],
    donePress: anim(s.taps(p.done)),
    cursor: {
      ...cursorBase(Colors),
      ...anim(
        s.cursor([
          hidden(0, REST),
          [0.25, ...REST, "up"],
          ...tap(p.pill, PILL),
          ...middleTaps,
          ...tap(p.profileTap, method === "code" ? CREATE_ROW : PROFILE_CARD),
          ...park(p.profileTap + 0.3),
          hidden(p.done - 0.3, DONE_BUTTON),
          ...tap(p.done, DONE_BUTTON),
          hidden(p.done + 0.3, DONE_BUTTON),
        ]),
      ),
    },
  });
};

const SCENE_STYLES = {
  orbit: makeSceneStyles("orbit"),
  qr: makeSceneStyles("qr"),
  code: makeSceneStyles("code"),
};

//same laptop glyph as the hub icon
function Laptop({ width, color }: { width: number; color: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <View
        style={{
          width,
          height: Math.round(width * 0.62),
          borderWidth: 2,
          borderColor: color,
          borderRadius: Radius.xs,
        }}
      />
      <View
        style={{
          width: Math.round(width * 1.3),
          height: 2,
          marginTop: 1,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function Phone({ width, color }: { width: number; color: string }) {
  return (
    <View
      style={{
        width,
        height: Math.round(width * 1.6),
        borderWidth: 2,
        borderColor: color,
        borderRadius: Radius.xxs,
      }}
    />
  );
}

//one way to join, from the welcome page to the hub
function MethodScene({ method }: { method: Method }) {
  const styles = useThemedStyles(makeStyles);
  const a = useThemedStyles(SCENE_STYLES[method]);
  const Colors = useColors();
  const manual = method !== "orbit";
  const chars = [
    a.char0,
    a.char1,
    a.char2,
    a.char3,
    a.char4,
    a.char5,
    a.char6,
    a.char7,
  ];
  const unlockDots = [a.unlock0, a.unlock1, a.unlock2, a.unlock3, a.unlock4];
  const passDots = [a.pass0, a.pass1, a.pass2, a.pass3, a.pass4];
  const confirmDots = [
    a.confirm0,
    a.confirm1,
    a.confirm2,
    a.confirm3,
    a.confirm4,
  ];

  const plus = (ink?: boolean) => (
    <View style={styles.smallPlus}>
      <View style={[styles.smallPlusH, ink && styles.iconInk]} />
      <View style={[styles.smallPlusV, ink && styles.iconInk]} />
    </View>
  );
  const button = (icon: "plus" | "link" | "check") => (
    <>
      {icon === "plus" ? (
        plus()
      ) : (
        <View style={icon === "link" ? styles.linkIcon : styles.checkIcon} />
      )}
      <View style={styles.buttonText} />
    </>
  );
  const field = (top: number, dots: object[]) => (
    <View style={[styles.field, { top }]}>
      <View style={styles.fieldIcon} />
      {dots.map((dot, i) => (
        <Animated.View key={i} style={[styles.dot, dot]} />
      ))}
    </View>
  );

  return (
    <Animated.View style={[styles.layer, a.scene]}>
      {/* sampler welcome */}
      <Animated.View style={[styles.layer, a.welcomeOn]}>
        <ChatTopBar sampler middleOnly />
        <View style={styles.welcomeTitle} />
        <View
          style={[styles.welcomeHelp, { left: 73, top: 112, width: 190 }]}
        />
        <View
          style={[styles.welcomeHelp, { left: 98, top: 120, width: 140 }]}
        />
        <Animated.View style={[styles.welcomePill, a.pillPress]}>
          <View style={styles.pillText} />
        </Animated.View>
      </Animated.View>

      {/* sampler home, this device joined the orbit */}
      <Animated.View style={[styles.layer, a.homeOn]}>
        <ChatTopBar sampler />
        <View style={styles.homeLabel} />
        <View style={styles.homeRing} />
        <View style={[styles.hub, styles.homeHub]}>
          <Laptop width={18} color={Colors.textOnPrimary} />
        </View>
        <Animated.View style={[styles.homeNode, a.homeNodeIn]}>
          <Phone width={9} color={Colors.textOnPrimary} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.scrim, a.scrimOn]} />

      {/* pairing sheet */}
      <Animated.View style={[styles.sheet, a.pairSheet]}>
        <View style={styles.handle} />

        <Animated.View style={[styles.page, a.orbitPage]}>
          <View style={styles.searchTitle} />
          <View style={styles.searchHelp} />
          <View style={styles.ripple} />
          <View style={[styles.ripple, styles.rippleLate]} />
          <View style={[styles.hub, styles.orbitHub]}>
            <Phone width={12} color={Colors.textOnPrimary} />
          </View>
          <Animated.View style={[styles.orbitNode, a.nodeIn]}>
            <Animated.View
              style={[styles.nodeCircle, !manual && a.pageTapPress]}
            >
              <Laptop width={13} color={Colors.textPrimary} />
            </Animated.View>
          </Animated.View>
          <Animated.View style={[styles.row, manual && a.pageTapPress]}>
            {plus(true)}
            <View style={[styles.rowText, { width: 110 }]} />
          </Animated.View>
        </Animated.View>

        {manual && (
          <Animated.View style={[styles.page, a.manualPage]}>
            <Animated.View style={[styles.layer, a.manualFade]}>
              <View style={styles.backButton}>
                <View style={styles.backChevron} />
              </View>
              <View style={styles.switch}>
                <Animated.View
                  style={[
                    styles.switchSegment,
                    method === "code" && a.segmentSlide,
                  ]}
                />
                <View style={styles.switchSlot}>
                  <View style={styles.qrIcon} />
                  <View style={[styles.rowText, { width: 30 }]} />
                </View>
                <View style={styles.switchSlot}>
                  <View style={styles.codeIcon} />
                  <View style={[styles.rowText, { width: 34 }]} />
                </View>
              </View>

              <Animated.View
                style={[styles.layer, method === "code" && a.cameraOff]}
              >
                <View style={[styles.label, { top: 46, width: 70 }]} />
                <View style={styles.camera}>
                  {method === "qr" && (
                    <Animated.View style={[styles.qr, a.qrIn]}>
                      <View style={[styles.finder, { left: 0, top: 0 }]} />
                      <View style={[styles.finder, { right: 0, top: 0 }]} />
                      <View style={[styles.finder, { left: 0, bottom: 0 }]} />
                      {[
                        [24, 4],
                        [30, 14],
                        [22, 24],
                        [36, 30],
                        [26, 40],
                        [44, 44],
                        [4, 26],
                      ].map(([left, top], i) => (
                        <View key={i} style={[styles.qrDot, { left, top }]} />
                      ))}
                    </Animated.View>
                  )}
                  {[
                    styles.cornerTL,
                    styles.cornerTR,
                    styles.cornerBL,
                    styles.cornerBR,
                  ].map((corner, i) => (
                    <Animated.View
                      key={i}
                      style={[
                        styles.corner,
                        corner,
                        method === "qr" && a.cornerLock,
                      ]}
                    />
                  ))}
                </View>
              </Animated.View>

              {method === "code" && (
                <Animated.View style={[styles.layer, a.codeOn]}>
                  <View style={[styles.label, { top: 46, width: 40 }]} />
                  <View style={[styles.help, { top: 58, width: 220 }]} />
                  <View style={styles.codeRow}>
                    {chars.map((char, i) => (
                      <View key={i} style={styles.codeSlot}>
                        {i === 4 && <View style={styles.codeDash} />}
                        <View style={styles.codeBox}>
                          <Animated.View style={[styles.codeChar, char]} />
                        </View>
                      </View>
                    ))}
                  </View>
                  <Animated.View style={[styles.layer, a.pairReady]}>
                    <Animated.View style={[styles.highlight, a.pairPress]}>
                      {button("plus")}
                    </Animated.View>
                  </Animated.View>
                </Animated.View>
              )}
            </Animated.View>
          </Animated.View>
        )}

        <Animated.View style={[styles.page, a.foundPage]}>
          <View style={styles.foundName} />
          <View style={styles.foundIcon}>
            <Laptop width={40} color={Colors.textPrimary} />
          </View>
          <View style={[styles.help, { left: 103, top: 104, width: 130 }]} />
          <View style={[styles.help, { left: 140, top: 114, width: 56 }]} />
          <Animated.View style={[styles.highlight, a.linkPress]}>
            {button("link")}
          </Animated.View>
        </Animated.View>
      </Animated.View>

      {/* profile sheet */}
      <Animated.View style={[styles.sheet, a.profileSheet]}>
        <View style={styles.handle} />
        <Animated.View style={[styles.page, a.pickPage]}>
          <View style={[styles.label, { top: 20, width: 90 }]} />
          <View style={[styles.help, { top: 32, width: 220 }]} />
          <Animated.View
            style={[styles.profileCompact, method !== "code" && a.profilePress]}
          >
            <View style={[styles.cardName, { width: 60 }]} />
            <View style={styles.cardLogo} />
            <View style={styles.butterfly} />
          </Animated.View>
          <Animated.View
            style={[
              styles.row,
              styles.createRow,
              method === "code" && a.profilePress,
            ]}
          >
            {plus(true)}
            <View style={[styles.rowText, { width: 90 }]} />
          </Animated.View>
        </Animated.View>

        {method === "code" ? (
          <Animated.View style={[styles.page, a.nextPage]}>
            <View style={styles.profileWide}>
              <Animated.View style={[styles.cardName, a.nameTyping]} />
              <View style={[styles.butterfly, styles.butterflySmall]} />
            </View>
            <View style={[styles.field, { top: 74 }]}>
              <View style={styles.fieldIcon} />
              <Animated.View style={[styles.typed, a.nameTyping]} />
            </View>
            {field(104, passDots)}
            {field(134, confirmDots)}
            <Animated.View
              style={[styles.highlight, styles.doneButton, a.donePress]}
            >
              {button("plus")}
            </Animated.View>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.page, a.nextPage]}>
            <View style={styles.profileWide}>
              <View style={[styles.cardName, { width: 60 }]} />
              <View style={[styles.butterfly, styles.butterflySmall]} />
            </View>
            <View style={[styles.label, { top: 78, width: 70 }]} />
            <View style={[styles.help, { top: 90, width: 200 }]} />
            {field(102, unlockDots)}
            <Animated.View
              style={[styles.highlight, styles.doneButton, a.donePress]}
            >
              {button("check")}
            </Animated.View>
          </Animated.View>
        )}
      </Animated.View>

      {/* pairing in progress */}
      {manual && (
        <Animated.View style={[styles.layer, a.modalOn]}>
          <View style={styles.modalScrim} />
          <View style={styles.modal}>
            <View style={styles.spinner} />
            <View style={[styles.help, { left: 28, top: 48, width: 80 }]} />
          </View>
        </Animated.View>
      )}

      <Animated.View style={a.cursor} />
    </Animated.View>
  );
}

//real flows: orbit, qr, code, each up to the hub
export default function SamplerAnimation() {
  const styles = useThemedStyles(makeStyles);
  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      <MethodScene method="orbit" />
      <MethodScene method="qr" />
      <MethodScene method="code" />
    </HelpAnimationFrame>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  css.create({
    background: { backgroundColor: Colors.surfaceSubtle },
    layer: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
    },
    welcomeTitle: {
      position: "absolute",
      left: 98,
      top: 92,
      width: 140,
      height: 9,
      borderRadius: 4,
      backgroundColor: Colors.textPrimary,
    },
    welcomeHelp: {
      position: "absolute",
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    welcomePill: {
      position: "absolute",
      left: 118,
      top: 134,
      width: 100,
      height: 24,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    pillText: {
      width: 60,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textSecondary,
    },
    homeLabel: {
      position: "absolute",
      left: 16,
      top: 48,
      width: 70,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    homeRing: {
      position: "absolute",
      left: 102,
      top: 70,
      width: 132,
      height: 132,
      borderRadius: 66,
      borderWidth: 2,
      borderStyle: "dashed",
      borderColor: Colors.border,
    },
    hub: {
      position: "absolute",
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    homeHub: { left: 146, top: 114 },
    homeNode: {
      position: "absolute",
      left: 207,
      top: 83,
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: Colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    scrim: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      backgroundColor: Colors.scrimDrawer,
    },
    sheet: {
      position: "absolute",
      left: 0,
      top: SHEET_TOP,
      width: W,
      height: SHEET_H + 4,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.groupedBackground,
      overflow: "hidden",
    },
    handle: {
      position: "absolute",
      left: 146,
      top: 6,
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    page: {
      position: "absolute",
      left: 0,
      top: 0,
      width: W,
      height: SHEET_H,
    },
    searchTitle: {
      position: "absolute",
      left: 108,
      top: 20,
      width: 120,
      height: 8,
      borderRadius: 4,
      backgroundColor: Colors.textPrimary,
    },
    searchHelp: {
      position: "absolute",
      left: 83,
      top: 34,
      width: 170,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    orbitHub: { left: 146, top: 74 },
    //waves leaving the hub
    ripple: {
      position: "absolute",
      left: 146,
      top: 74,
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: Colors.primary,
      animationName: {
        from: { opacity: 0.7, transform: [{ scale: 1 }] },
        to: { opacity: 0, transform: [{ scale: 3 }] },
      },
      animationDuration: "2.4s",
      animationIterationCount: "infinite",
      animationTimingFunction: "ease-out",
    },
    rippleLate: { animationDelay: "1.2s" },
    orbitNode: {
      position: "absolute",
      left: 223,
      top: 61,
      width: 30,
      height: 30,
    },
    nodeCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    row: {
      position: "absolute",
      left: 12,
      top: 160,
      width: 312,
      height: 28,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
    },
    createRow: { top: 126 },
    rowText: {
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textSecondary,
    },
    iconInk: { backgroundColor: Colors.textPrimary },
    backButton: {
      position: "absolute",
      left: 12,
      top: 12,
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    backChevron: {
      width: 6,
      height: 6,
      marginLeft: 2,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: Colors.textPrimary,
      transform: [{ rotate: "45deg" }],
    },
    switch: {
      position: "absolute",
      left: 44,
      top: 12,
      width: 280,
      height: 26,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
    },
    switchSegment: {
      position: "absolute",
      left: 2,
      top: 2,
      width: 134,
      height: 18,
      borderRadius: Radius.lg,
      backgroundColor: Colors.primary,
    },
    switchSlot: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
    qrIcon: {
      width: 8,
      height: 8,
      borderWidth: 2,
      borderColor: Colors.textPrimary,
      borderRadius: 1,
    },
    codeIcon: {
      width: 10,
      height: 7,
      borderWidth: 2,
      borderColor: Colors.textPrimary,
      borderRadius: 2,
    },
    label: {
      position: "absolute",
      left: 14,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    help: {
      position: "absolute",
      left: 14,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    camera: {
      position: "absolute",
      left: 108,
      top: 58,
      width: 120,
      height: 96,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.responseSurface,
      overflow: "hidden",
    },
    qr: {
      position: "absolute",
      left: 30,
      top: 18,
      width: 56,
      height: 56,
    },
    finder: {
      position: "absolute",
      width: 16,
      height: 16,
      borderWidth: 3,
      borderColor: Colors.responseText,
      borderRadius: 2,
    },
    qrDot: {
      position: "absolute",
      width: 6,
      height: 6,
      borderRadius: 1,
      backgroundColor: Colors.responseText,
    },
    corner: {
      position: "absolute",
      width: 14,
      height: 14,
      borderColor: Colors.whiteSoft,
    },
    cornerTL: { left: 10, top: 10, borderLeftWidth: 2, borderTopWidth: 2 },
    cornerTR: { right: 10, top: 10, borderRightWidth: 2, borderTopWidth: 2 },
    cornerBL: {
      left: 10,
      bottom: 10,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
    },
    cornerBR: {
      right: 10,
      bottom: 10,
      borderRightWidth: 2,
      borderBottomWidth: 2,
    },
    codeRow: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 80,
      flexDirection: "row",
      justifyContent: "center",
      gap: 4,
    },
    codeSlot: { flexDirection: "row", alignItems: "center", gap: 4 },
    codeDash: {
      width: 8,
      height: 2,
      marginHorizontal: 2,
      borderRadius: 1,
      backgroundColor: Colors.textMuted,
    },
    codeBox: {
      width: 24,
      height: 30,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.lg,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    codeChar: {
      width: 8,
      height: 11,
      borderRadius: 2,
      backgroundColor: Colors.textPrimary,
    },
    highlight: {
      position: "absolute",
      left: 12,
      top: 160,
      width: 312,
      height: 28,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    doneButton: { top: 166 },
    smallPlus: { width: 10, height: 10 },
    smallPlusH: {
      position: "absolute",
      left: 0,
      top: 4,
      width: 10,
      height: 2,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    smallPlusV: {
      position: "absolute",
      left: 4,
      top: 0,
      width: 2,
      height: 10,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    linkIcon: {
      width: 12,
      height: 7,
      borderRadius: 4,
      borderWidth: 2,
      borderColor: Colors.textOnPrimary,
    },
    checkIcon: {
      width: 10,
      height: 5,
      marginTop: -3,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: Colors.textOnPrimary,
      transform: [{ rotate: "-45deg" }],
    },
    buttonText: {
      width: 70,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    foundName: {
      position: "absolute",
      left: 123,
      top: 20,
      width: 90,
      height: 8,
      borderRadius: 4,
      backgroundColor: Colors.textPrimary,
    },
    foundIcon: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 52,
      alignItems: "center",
    },
    profileCompact: {
      position: "absolute",
      left: 12,
      top: 46,
      width: 200,
      height: 70,
      borderRadius: Radius.xl,
      backgroundColor: Colors.primary,
    },
    profileWide: {
      position: "absolute",
      left: 12,
      top: 16,
      width: 312,
      height: 48,
      borderRadius: Radius.xl,
      backgroundColor: Colors.primary,
    },
    cardName: {
      position: "absolute",
      left: 12,
      top: 12,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textOnPrimary,
    },
    cardLogo: {
      position: "absolute",
      left: 12,
      bottom: 10,
      width: 14,
      height: 14,
      borderRadius: Radius.xs,
      backgroundColor: Colors.whiteDim,
    },
    butterfly: {
      position: "absolute",
      right: 14,
      top: 13,
      width: 44,
      height: 44,
      borderRadius: Radius.lg,
      backgroundColor: Colors.whiteFaint,
    },
    butterflySmall: { top: 9, width: 30, height: 30 },
    field: {
      position: "absolute",
      left: 12,
      width: 312,
      height: 24,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
    },
    fieldIcon: {
      width: 10,
      height: 10,
      marginRight: 4,
      borderRadius: Radius.xs,
      backgroundColor: Colors.textMuted,
    },
    typed: {
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textPrimary,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textPrimary,
    },
    modalScrim: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      backgroundColor: Colors.scrimModal,
    },
    modal: {
      position: "absolute",
      left: 98,
      top: 77,
      width: 140,
      height: 70,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.huge,
      backgroundColor: Colors.surface,
      alignItems: "center",
    },
    spinner: {
      marginTop: 14,
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 3,
      borderColor: Colors.primary,
      borderTopColor: "transparent",
      animationName: {
        from: { transform: [{ rotate: "0deg" }] },
        to: { transform: [{ rotate: "360deg" }] },
      },
      animationDuration: "0.9s",
      animationIterationCount: "infinite",
      animationTimingFunction: "linear",
    },
  });
