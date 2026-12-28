/**
 * The small programs that draw the opening shot on the graphics card. Each piece of metal carries its own
 * times, so that the card decides what shows at a moment and nothing has to be rebuilt.
 *
 * All colors are written exactly as the style sheet has them. The light around the wires only falls on what
 * lies behind them, so the upper side of a wire has the color of its layer, as in the studio.
 */

/** Shared by everything: the time, the camera's fog, and the background it leads to. */
const COMMON = /* glsl */ `
uniform float uTime;
uniform float uFog;
uniform vec3 uBackground;
`;
/** Whatever is far away fades into the background, while the camera is close to the chip. */
const PLACE = /* glsl */ `
void place(vec3 at) {
  vec4 seen = viewMatrix * vec4(at, 1.0);
  float far = -seen.z * uFog;
  vFog = 1.0 - exp(-far * far);
  gl_Position = projectionMatrix * seen;
}
/** Moves something out of the picture. */
void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
`;
const FINISH = /* glsl */ `
void finish(vec3 color, float alpha) {
  gl_FragColor = vec4(mix(color, uBackground, vFog), alpha);
}
`;
/** A net at 0 is dark. When a value arrives, the whole net lights up for a moment. */
const SIGNAL = /* glsl */ `
uniform float uSignals;
/** The brightness of a net, and how much of its flash is left. */
vec2 signalOf(vec4 changes) {
  bool isSecond = uTime >= changes.z;
  bool isFirst = uTime >= changes.x;
  float value = isSecond ? changes.w : (isFirst ? changes.y : 1.0);
  float since = uTime - (isSecond ? changes.z : changes.x);
  float flash = isFirst ? exp(-since / 0.16) : 0.0;
  return vec2(mix(1.0, value > 0.5 ? 1.0 : 0.36, uSignals), flash * uSignals);
}
`;

/** How far a gate rises in the middle of a long way, and the threads with it. In micrometers. */
const LIFT = "2.2";
const GROW = "0.22";
const FADE = "0.12";

export const wire = {
  vertex: /* glsl */ `
${COMMON}${SIGNAL}
uniform float uHeights[5];
uniform float uWidths[5];
uniform float uThick;
attribute vec2 aFrom;
attribute vec2 aWay;
attribute float aLayer;
attribute vec2 aLife;
attribute vec4 aSignal;
varying vec3 vNormal;
varying vec2 vOn;
varying float vWide;
varying float vLayer;
varying vec2 vSignal;
varying float vFog;
${PLACE}
void main() {
  int layer = int(aLayer + 0.5);
  float gone = clamp((uTime - aLife.y) / ${FADE}, 0.0, 1.0);
  if (uTime < aLife.x || gone >= 1.0) { hide(); return; }
  float wide = uWidths[layer] * (1.0 - gone);
  // It grows from one end to the other.
  vec2 way = aWay * smoothstep(-0.05, 1.0, (uTime - aLife.x) / ${GROW});
  float length = abs(aWay.x) + abs(aWay.y);
  vec2 along = length > 0.0 ? aWay / length : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  vec2 on = vec2(position.x * (abs(way.x) + abs(way.y) + wide), position.z * wide);
  vec2 flat2 = aFrom + 0.5 * way + along * on.x + across * on.y;
  vOn = on;
  vWide = wide;
  vLayer = aLayer;
  vNormal = normal;
  vSignal = signalOf(aSignal);
  place(vec3(flat2.x, uHeights[layer] + position.y * uThick, flat2.y));
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec3 uColors[5];
varying vec3 vNormal;
varying vec2 vOn;
varying float vWide;
varying float vLayer;
varying vec2 vSignal;
varying float vFog;
${FINISH}
void main() {
  vec3 color = uColors[int(vLayer + 0.5)];
  // Slanted lines, as on a twisted thread. Where they get finer than a pixel, their average is left.
  float turns = (vOn.x + 0.8 * vOn.y) / (1.25 * vWide);
  float fine = smoothstep(0.2, 0.55, fwidth(turns));
  float line = 1.0 - smoothstep(0.16, 0.24, abs(fract(turns) - 0.5));
  color *= 1.0 - 0.3 * mix(line, 0.0, fine);
  // The sides are darker than the top, so that a wire looks like a body.
  float side = vNormal.y > 0.5 ? 1.0 : (abs(vNormal.x) > 0.5 ? 0.42 : 0.55);
  color *= side * vSignal.x;
  color = mix(color, vec3(1.0), 0.85 * vSignal.y);
  finish(color, 1.0);
}`,
};

export const via = {
  vertex: /* glsl */ `
${COMMON}${SIGNAL}
uniform float uHeights[5];
uniform float uGateTop;
attribute vec2 aFrom;
attribute float aLayer;
attribute vec2 aLife;
attribute vec4 aSignal;
varying vec3 vNormal;
varying vec2 vSignal;
varying float vFog;
${PLACE}
void main() {
  int layer = int(aLayer + 0.5);
  if (uTime < aLife.x || uTime >= aLife.y) { hide(); return; }
  float low = layer == 1 ? uGateTop : uHeights[layer - 1];
  float high = mix(low, uHeights[layer], smoothstep(-0.05, 1.0, (uTime - aLife.x) / ${GROW}));
  vNormal = normal;
  vSignal = signalOf(aSignal);
  float wide = 0.1;
  place(vec3(aFrom.x + position.x * wide, mix(low, high, position.y + 0.5), aFrom.y + position.z * wide));
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec3 uThread;
varying vec3 vNormal;
varying vec2 vSignal;
varying float vFog;
${FINISH}
void main() {
  vec3 color = uThread * (abs(vNormal.x) > 0.5 ? 0.3 : 0.4) * vSignal.x;
  finish(mix(color, vec3(1.0), 0.6 * vSignal.y), 1.0);
}`,
};

export const gate = {
  vertex: /* glsl */ `
${COMMON}
uniform float uGateTop;
attribute vec3 aCorner;
attribute float aWide;
attribute float aKind;
attribute float aMotion;
varying vec3 vNormal;
varying vec2 vOn;
varying vec2 vSize;
varying float vKind;
varying float vMotion;
varying float vFog;
${PLACE}
void main() {
  // aCorner.z is 0 for a gate that is not there yet, and grows to 1 when it arrives.
  if (aCorner.z <= 0.0) { hide(); return; }
  vSize = vec2(aWide - 0.2, 2.72 - 0.68);
  vOn = (position.xz + 0.5) * vSize;
  vNormal = normal;
  vKind = aKind;
  vMotion = aMotion;
  float lift = ${LIFT} * aMotion;
  place(vec3(aCorner.x + 0.1 + vOn.x, lift + (position.y + 0.5) * uGateTop * aCorner.z, aCorner.y - 2.72 + 0.34 + vOn.y));
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec3 uPatch;
uniform vec3 uThread;
varying vec3 vNormal;
varying vec2 vOn;
varying vec2 vSize;
varying float vKind;
varying float vMotion;
varying float vFog;
${FINISH}
/** 1 on a line of some width around 0, and 0 beside it. Never thinner than a pixel. */
float line(float at, float wide) {
  float pixel = fwidth(at);
  float half_ = max(wide, pixel) * 0.5;
  return (1.0 - smoothstep(half_ - 0.5 * pixel, half_ + 0.5 * pixel, abs(at))) * min(1.0, wide / pixel);
}
void main() {
  if (vNormal.y < 0.5) { finish(uPatch * (abs(vNormal.x) > 0.5 ? 0.75 : 1.0), 1.0); return; }
  vec3 color = uPatch * 1.7;
  // Each kind has its own weave, as in the studio.
  float at = vKind < 0.5 ? vOn.y : (vKind < 1.5 ? vOn.x : (vOn.x + vOn.y) * 0.7);
  float every = 0.17;
  float weave = line((fract(at / every) - 0.5) * every, 0.03);
  color = mix(color, uThread, 0.12 * weave);
  // The seam, a dashed line inside the edge.
  vec2 edge = min(vOn, vSize - vOn);
  float inset = 0.13;
  bool isLong = edge.y < edge.x;
  float dash = smoothstep(0.42, 0.46, abs(fract((isLong ? vOn.x : vOn.y) / 0.42) - 0.5) + 0.22);
  float seam = line(min(edge.x, edge.y) - inset, 0.055);
  float finer = smoothstep(0.1, 0.5, fwidth(vOn.x) / 0.42);
  color = mix(color, uThread, seam * mix(1.0 - dash, 0.6, finer) * mix(0.6, 1.0, vMotion));
  finish(color, 1.0);
}`,
};

export const floor = {
  vertex: /* glsl */ `
${COMMON}
varying vec2 vAt;
varying float vFog;
${PLACE}
void main() {
  vAt = position.xz;
  place(position);
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec2 uSize;
uniform float uDrawn;
uniform vec3 uGround;
uniform vec3 uRail;
uniform vec3 uThread;
varying vec2 vAt;
varying float vFog;
${FINISH}
void main() {
  vec2 beyond = max(-vAt, vAt - uSize);
  float outside = max(beyond.x, beyond.y);
  float pixel = max(fwidth(vAt.x), fwidth(vAt.y));
  vec3 color = uBackground;
  if (outside < 0.0) {
    // The strips for the power rails, one along the lower edge of each row and one at the top.
    float strip = abs(fract(vAt.y / 2.72 + 0.5) - 0.5) * 2.72;
    float isRail = 1.0 - smoothstep(0.24 - 0.5 * pixel, 0.24 + 0.5 * pixel, strip);
    float isDrawn = step(vAt.x / uSize.x, uDrawn);
    color = mix(uBackground, mix(uGround, uRail, isRail), isDrawn);
  }
  // The outline draws itself once around the chip.
  float around = 2.0 * (uSize.x + uSize.y);
  vec2 at = clamp(vAt, vec2(0.0), uSize);
  float way = beyond.y > beyond.x
    ? (vAt.y > 0.5 * uSize.y ? at.x : uSize.x + uSize.y + (uSize.x - at.x))
    : (vAt.x > 0.5 * uSize.x ? uSize.x + (uSize.y - at.y) : around - uSize.y + at.y);
  float wide = max(0.12, pixel);
  float outline = 1.0 - smoothstep(0.5 * wide, 0.5 * wide + pixel, abs(outside - 0.35));
  color = mix(color, uThread, 0.55 * outline * step(way / around, uDrawn));
  finish(color, 1.0);
}`,
};

export const port = {
  vertex: /* glsl */ `
${COMMON}
uniform float uHeights[5];
uniform float uDrawn;
attribute vec2 aFrom;
varying vec3 vNormal;
varying float vFog;
${PLACE}
void main() {
  float size = 0.42 * smoothstep(0.8, 1.0, uDrawn);
  if (size <= 0.0) { hide(); return; }
  vNormal = normal;
  place(vec3(aFrom.x, uHeights[2], aFrom.y) + position * size);
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec3 uThread;
varying vec3 vNormal;
varying float vFog;
${FINISH}
void main() {
  finish(uThread * (vNormal.y > 0.5 ? 1.0 : (abs(vNormal.x) > 0.5 ? 0.5 : 0.7)), 1.0);
}`,
};

/** A white diamond above every place that several nets want. It lights up when it appears. */
export const conflict = {
  vertex: /* glsl */ `
${COMMON}
uniform float uHeights[5];
attribute vec2 aFrom;
attribute float aLayer;
attribute vec2 aLife;
uniform float uSpark;
varying vec2 vOn;
varying float vFog;
${PLACE}
void main() {
  if (uTime < aLife.x || uTime >= aLife.y) { hide(); return; }
  // Small enough close by that neighbors do not cover each other, and large enough from far away.
  float size = mix(0.55, 0.3, uSpark) + 0.5 * exp(-(uTime - aLife.x) / 0.12);
  vOn = position.xz * 2.0;
  place(vec3(aFrom.x + position.x * 2.0 * size, uHeights[int(aLayer + 0.5)] + 0.3, aFrom.y + position.z * 2.0 * size));
}`,
  fragment: /* glsl */ `
${COMMON}
varying vec2 vOn;
varying float vFog;
${FINISH}
void main() {
  float at = abs(vOn.x) + abs(vOn.y);
  float pixel = fwidth(at);
  float ring = smoothstep(0.62 - pixel, 0.62, at) * (1.0 - smoothstep(1.0 - pixel, 1.0, at));
  if (ring <= 0.01) discard;
  finish(vec3(1.0), ring);
}`,
};

/** A connection without metal: an arc from pin to pin, about one pixel wide at any distance. */
export const thread = {
  vertex: /* glsl */ `
${COMMON}
uniform vec2 uPixel;
uniform float uGateTop;
attribute vec4 aEnds;
attribute vec2 aLifts;
attribute vec2 aLife;
varying float vAcross;
varying float vShown;
varying float vFog;
vec4 bow(float at) {
  float high = min(7.0, 0.5 + 0.13 * distance(aEnds.xy, aEnds.zw));
  vec2 on = mix(aEnds.xy, aEnds.zw, at);
  float lift = ${LIFT} * mix(aLifts.x, aLifts.y, at);
  vec4 seen = viewMatrix * vec4(on.x, uGateTop + lift + 4.0 * high * at * (1.0 - at), on.y, 1.0);
  float far = -seen.z * uFog;
  vFog = 1.0 - exp(-far * far);
  return projectionMatrix * seen;
}
void main() {
  vShown = smoothstep(0.0, 0.3, uTime - aLife.x) * (1.0 - smoothstep(0.0, 0.18, uTime - aLife.y));
  if (vShown <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 here = bow(position.x);
  vec4 next = bow(position.x + 0.01);
  vec2 way = (next.xy / next.w - here.xy / here.w) / uPixel;
  vec2 across = normalize(vec2(-way.y, way.x) + vec2(1e-6, 0.0));
  vAcross = position.y;
  // One and a half pixels wide, with a soft edge.
  here.xy += across * uPixel * position.y * 1.25 * here.w;
  gl_Position = here;
}`,
  fragment: /* glsl */ `
${COMMON}
uniform vec3 uThread;
varying float vAcross;
varying float vShown;
varying float vFog;
void main() {
  float soft = 1.0 - smoothstep(0.35, 1.0, abs(vAcross));
  gl_FragColor = vec4(uThread, 0.42 * soft * vShown * (1.0 - vFog));
}`,
};

// --- The light around the wires

/** What each wire gives off, seen alone. met1 to met4 have a color channel each. */
export const lamp = {
  vertex: wire.vertex,
  fragment: /* glsl */ `
varying float vLayer;
varying vec2 vSignal;
varying float vFog;
void main() {
  float bright = (0.6 * vSignal.x + 0.4 * vSignal.y) * (1.0 - vFog);
  gl_FragColor = bright * vec4(equal(ivec4(int(vLayer + 0.5)), ivec4(1, 2, 3, 4)));
}`,
};

/** A sheet over the whole picture. */
const SHEET = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Blurs a picture in one direction. Two thirds of the light stay within one step. */
export const blur = {
  vertex: SHEET,
  fragment: /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uStep;
varying vec2 vAt;
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int k = -4; k <= 4; k++) {
    float far = float(k) * 0.625;
    float weight = exp(-0.5 * far * far);
    sum += weight * texture2D(uPicture, vAt + far * uStep);
    all += weight;
  }
  gl_FragColor = sum / all;
}`,
};

/** The light as it falls on whatever lies behind the wires. */
export const light = {
  vertex: SHEET,
  fragment: /* glsl */ `
uniform sampler2D uClose;
uniform sampler2D uWide;
uniform vec3 uColors[5];
varying vec2 vAt;
void main() {
  vec4 all = 0.8 * texture2D(uClose, vAt) + 1.6 * texture2D(uWide, vAt);
  // Only the strongest layer shines, as far as it is ahead of the next one. Red and blue together would be pink.
  float most = max(max(all.r, all.g), max(all.b, all.a));
  int layer = all.r == most ? 1 : (all.g == most ? 2 : (all.b == most ? 3 : 4));
  vec4 others = all * vec4(notEqual(ivec4(layer), ivec4(1, 2, 3, 4)));
  float ahead = most - max(max(others.r, others.g), max(others.b, others.a));
  // Many wires side by side are not much brighter than a single one.
  float bright = 0.25 * ahead / (ahead + 0.25);
  // The picture has no border that one could see.
  vec2 edge = min(vAt, 1.0 - vAt);
  gl_FragColor = vec4(uColors[layer] * bright * smoothstep(0.0, 0.04, min(edge.x, edge.y)), 1.0);
}`,
};
