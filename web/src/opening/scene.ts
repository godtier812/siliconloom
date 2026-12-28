/** Draws the opening shot with Three.js. What shows at a time comes from the model, and nothing else moves. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { type CameraView, REST, restView, type Vector, viewAt } from "./camera.ts";
import { Glow } from "./glow.ts";
import { NEVER, type OpeningModel } from "./model.ts";
import * as shaders from "./shaders.ts";

export interface SceneColors {
  readonly background: string;
  readonly ground: string;
  readonly rail: string;
  readonly patch: string;
  readonly thread: string;
  /** met1 to met4. */
  readonly layers: readonly string[];
}

const UM = 1 / 1000;
/** The height of met1 to met4 over the gates: close together at first, then pulled apart. */
const CLOSE = [1.9, 2.7, 3.7, 4.8];
const APART = [4.4, 8.6, 13.2, 17.4];
const GATE_TOP = 1.1;
/** Wires are drawn a little wider than they are, or they would be thinner than a pixel. */
const WIDER = [1.7, 1.7, 1.05, 1.05];

/** What is drawn first: the floor and the gates, then the light that falls on them, and then everything else. */
const [BEHIND, LIGHT, IN_FRONT] = [0, 1, 2];

/** The color as the style sheet has it. Three.js would convert it, and here nothing converts it back. */
const exact = (color: string) =>
  new Vector3(...[1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255));
const smooth = (share: number) => {
  const s = Math.min(1, Math.max(0, share));
  return s * s * (3 - 2 * s);
};

/** What decides how the chip is seen, apart from the time. */
export interface Look {
  /** In degrees. Undefined follows the flight of the camera. */
  readonly turn?: number | undefined;
  readonly tilt?: number | undefined;
}

export class OpeningScene {
  /** Whether the wires give off a soft light. */
  glow = true;
  readonly #model: OpeningModel;
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera();
  /** The outermost points of the finished chip. All of them stay in the picture at the end. */
  readonly #corners: readonly Vector[];
  /** The times at which the camera's fog, the layers and the signals change. */
  readonly #times: { route: number; routed: number; signals: number; rest: number };
  readonly #shared;
  readonly #gates: { corner: InstancedBufferAttribute; motion: InstancedBufferAttribute };
  readonly #threads: { ends: InstancedBufferAttribute; lifts: InstancedBufferAttribute };
  /** The wires and the vias, with the times at which their pieces are born, in order. */
  readonly #metal: readonly { geometry: InstancedBufferGeometry; births: readonly number[] }[];
  readonly #glow: Glow;
  #aspect = 1;

  constructor(context: WebGL2RenderingContext, model: OpeningModel, colors: SceneColors) {
    this.#model = model;
    this.#renderer = new WebGLRenderer({
      canvas: context.canvas as HTMLCanvasElement,
      context,
    });
    this.#scene.background = new Color(colors.background);
    const { data } = model;
    const [width, depth] = [data.size.width * UM, data.size.height * UM];
    const stage = (name: string) => data.stages.find((one) => one.stage === name)!;
    this.#corners = [
      ...[0, width].flatMap((x) => [0, depth].map((z): Vector => [x, 0, z])),
      ...data.ports.map(({ x, y }) => this.#at(x, y, APART[1])),
      ...model.pieces
        .filter(({ layer, isVia, died }) => layer > 2 && !isVia && died === NEVER)
        .flatMap(({ x1, y1, x2, y2, layer }) => [
          this.#at(x1, y1, APART[layer - 1]),
          this.#at(x2, y2, APART[layer - 1]),
        ]),
    ];
    this.#times = {
      route: model.timeOf(stage("route").start),
      routed: model.timeOf(stage("route").end),
      signals: model.timeOf(data.inputs[0].step),
      rest: model.timeOf(data.signals.at(-1)![0]),
    };

    const layers = [colors.background, ...colors.layers].map(exact);
    this.#shared = {
      uTime: { value: 0 },
      uFog: { value: 0 },
      uDrawn: { value: 0 },
      uSignals: { value: 0 },
      uHeights: { value: [0, ...CLOSE] },
      uWidths: { value: [0, ...data.widths.map((wide, l) => wide * UM * WIDER[l])] },
      uThick: { value: 0.14 },
      uGateTop: { value: GATE_TOP },
      uSize: { value: new Vector2(width, depth) },
      uPixel: { value: new Vector2(1, 1) },
      uSpark: { value: 1 },
      uColors: { value: layers },
      uBackground: { value: exact(colors.background) },
      uGround: { value: exact(colors.ground) },
      uRail: { value: exact(colors.rail) },
      uPatch: { value: exact(colors.patch) },
      uThread: { value: exact(colors.thread) },
    };

    const plane = new PlaneGeometry(width + 60, depth + 60).rotateX(-Math.PI / 2);
    this.#add(plane.translate(width / 2, 0, depth / 2), shaders.floor, false, BEHIND);
    this.#gates = this.#addGates();
    this.#threads = this.#addThreads();
    this.#metal = this.#addMetal();
    this.#glow = new Glow(this.#renderer, this.#metal[0].geometry, this.#shared);
    this.#glow.sheet.renderOrder = LIGHT;
    this.#scene.add(this.#glow.sheet);
    const cube = this.#many({
      aFrom: [2, data.ports.flatMap(({ x, y }) => this.#flat(x, y))],
    });
    this.#add(cube, shaders.port);
    const diamond = this.#many(
      {
        aFrom: [2, model.conflicts.flatMap(({ x, y }) => this.#flat(x, y))],
        aLayer: [1, model.conflicts.map(({ layer }) => layer)],
        aLife: [2, model.conflicts.flatMap(({ born, died }) => [born, died])],
      },
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    );
    this.#add(diamond, shaders.conflict, true);
  }

  /** A point above the chip, for the camera. */
  #at(x: number, y: number, height: number): Vector {
    const [across, toViewer] = this.#flat(x, y);
    return [across, height, toViewer];
  }

  /** From the chip's plane, where y points up, to the floor of the scene, where z points to the viewer. */
  #flat(x: number, y: number): [number, number] {
    return [x * UM, (this.#model.data.size.height - y) * UM];
  }

  /** One shape, drawn once for each entry of the lists. Each list has a number of values per entry. */
  #many(
    lists: Record<string, readonly [size: number, values: number[]]>,
    shape: BufferGeometry = new BoxGeometry(1, 1, 1),
  ): InstancedBufferGeometry {
    const geometry = new InstancedBufferGeometry();
    geometry.index = shape.index;
    geometry.setAttribute("position", shape.getAttribute("position"));
    geometry.setAttribute("normal", shape.getAttribute("normal"));
    for (const [name, [size, values]] of Object.entries(lists)) {
      geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size));
      geometry.instanceCount = values.length / size;
    }
    return geometry;
  }

  #add(
    geometry: BufferGeometry,
    { vertex, fragment }: { vertex: string; fragment: string },
    isSeeThrough = false,
    order = IN_FRONT,
  ): void {
    const material = new ShaderMaterial({
      uniforms: this.#shared,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: isSeeThrough,
      depthWrite: !isSeeThrough,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false; // the shapes only get their places on the graphics card
    mesh.renderOrder = order;
    this.#scene.add(mesh);
  }

  #addGates() {
    const { data } = this.#model;
    const count = data.kinds.length;
    const geometry = this.#many({
      aCorner: [3, Array<number>(3 * count).fill(0)],
      aMotion: [1, Array<number>(count).fill(0)],
      aWide: [1, data.kinds.map((kind) => data.cells[kind].width * UM)],
      aKind: [
        1,
        data.kinds.map((kind) => ["and2_1", "or2_1", "xor2_1"].indexOf(data.cells[kind].name)),
      ],
    });
    const [corner, motion] = ["aCorner", "aMotion"].map((name) => {
      const list = geometry.getAttribute(name) as InstancedBufferAttribute;
      return list.setUsage(DynamicDrawUsage);
    });
    this.#add(geometry, shaders.gate, false, BEHIND);
    return { corner, motion };
  }

  /** Thin arcs. Each one is a ribbon of small pieces, and the graphics card bends it. */
  #addThreads() {
    const { threads } = this.#model;
    const parts = 18;
    const ribbon = new BufferGeometry();
    const points = Array.from({ length: parts + 1 }, (_, k) => [k / parts, -1, 0, k / parts, 1, 0]);
    const corners = Array.from({ length: parts }, (_, k) => 2 * k).flatMap((k) => [
      ...[k, k + 2, k + 1],
      ...[k + 1, k + 2, k + 3],
    ]);
    const list = new BufferAttribute(new Float32Array(points.flat()), 3);
    ribbon.setAttribute("position", list).setAttribute("normal", list).setIndex(corners);
    const geometry = this.#many(
      {
        aEnds: [4, Array<number>(4 * threads.length).fill(0)],
        aLifts: [2, Array<number>(2 * threads.length).fill(0)],
        aLife: [2, threads.flatMap(({ born, died }) => [born, died])],
      },
      ribbon,
    );
    const [ends, lifts] = ["aEnds", "aLifts"].map((name) => {
      const own = geometry.getAttribute(name) as InstancedBufferAttribute;
      return own.setUsage(DynamicDrawUsage);
    });
    this.#add(geometry, shaders.thread, true);
    return { ends, lifts };
  }

  #addMetal() {
    const { pieces } = this.#model;
    /** The times and values of a net's two changes. A net without a change keeps NEVER. */
    const signalOf = (net: number) => {
      const [first, second] = this.#model.changesOf(net);
      return [first?.time ?? NEVER, first?.value ?? 0, second?.time ?? NEVER, second?.value ?? 0];
    };
    return [false, true].map((isVia) => {
      const own = pieces.filter((piece) => piece.isVia === isVia);
      const lists: Record<string, readonly [number, number[]]> = {
        aFrom: [2, own.flatMap(({ x1, y1 }) => this.#flat(x1, y1))],
        aLayer: [1, own.map(({ layer }) => layer)],
        aLife: [2, own.flatMap(({ born, died }) => [born, died])],
        aSignal: [4, own.flatMap(({ net }) => signalOf(net))],
      };
      if (!isVia) {
        lists["aWay"] = [2, own.flatMap(({ x1, y1, x2, y2 }) => [(x2 - x1) * UM, (y1 - y2) * UM])];
      }
      const geometry = this.#many(lists);
      this.#add(geometry, isVia ? shaders.via : shaders.wire);
      return { geometry, births: own.map(({ born }) => born) };
    });
  }

  /** `density` says how many pixels of the picture one unit of the layout gets. */
  resize(width: number, height: number, density: number): void {
    this.#aspect = width / height;
    this.#glow.resize(this.#aspect);
    this.#renderer.setPixelRatio(density);
    this.#renderer.setSize(width, height, false);
    this.#shared.uPixel.value.set(2 / width, 2 / height);
  }

  /** The camera at some time, for a visitor who turned the chip or for the flight. */
  viewAt(time: number, { turn, tilt }: Look = {}): CameraView {
    return turn === undefined
      ? viewAt(time, this.#model.duration, this.#corners, this.#aspect)
      : restView(this.#corners, this.#aspect, turn, tilt);
  }

  /** The heights of met1 to met4 at some time. */
  heightsAt(time: number): number[] {
    const { route, routed } = this.#times;
    const share = smooth((time - route - 0.3) / (routed - route + 0.2));
    return CLOSE.map((low, l) => low + share * (APART[l] - low));
  }

  draw(time: number, look?: Look): void {
    const shared = this.#shared;
    const { signals, rest } = this.#times;
    const view = this.viewAt(time, look);
    shared.uTime.value = time;
    shared.uDrawn.value = Math.min(1, time / this.#model.timeOf(this.#model.data.stages[1].start));
    shared.uHeights.value = [0, ...this.heightsAt(time)];
    // The signals fade in, and at the end the finished chip shows its plain colors again.
    shared.uSignals.value =
      smooth((time - signals) / 0.25) * (1 - smooth((time - rest - 0.35) / 0.6));
    // Fog only while the camera is close, so that the finished chip has its exact colors.
    const height = view.position[1];
    const closeness = 1 - smooth((height - 14) / 26);
    shared.uFog.value = 0.015 * closeness;
    shared.uSpark.value = closeness;

    const gates = this.#model.gatesAt(time);
    const { corner, motion } = this.#gates;
    gates.forEach((gate, i) => {
      const [x, z] = this.#flat(gate.x, gate.y);
      const arrived = gate.isDown ? smooth((time - this.#model.puts[i]) / 0.25) * 0.98 + 0.02 : 0;
      corner.setXYZ(i, x, z, arrived);
      motion.setX(i, gate.motion);
    });
    corner.needsUpdate = motion.needsUpdate = true;
    const { ends, lifts } = this.#threads;
    this.#model.threadsAt(time, gates).forEach((thread, i) => {
      ends.setXYZW(i, ...this.#flat(thread.x1, thread.y1), ...this.#flat(thread.x2, thread.y2));
      lifts.setXY(i, thread.motion1, thread.motion2);
    });
    ends.needsUpdate = lifts.needsUpdate = true;

    // Pieces that do not exist yet are not even sent to the graphics card.
    for (const { geometry, births } of this.#metal) {
      geometry.instanceCount = births.findLastIndex((born) => born <= time) + 1;
    }

    this.#camera.fov = view.angle;
    this.#camera.aspect = this.#aspect;
    const distance = Math.hypot(...view.position.map((part, k) => part - view.target[k]));
    [this.#camera.near, this.#camera.far] = [distance / 60, distance * 6];
    this.#camera.position.set(...view.position);
    this.#camera.lookAt(...view.target);
    this.#camera.updateProjectionMatrix();
    this.#glow.sheet.visible = this.glow;
    if (this.glow) this.#glow.draw(this.#camera);
    this.#renderer.render(this.#scene, this.#camera);
  }

  /** The width of the last picture, in heights. */
  get aspect(): number {
    return this.#aspect;
  }

  /** From where the finished chip is seen at first. */
  get rest(): { readonly turn: number; readonly tilt: number } {
    return REST;
  }

  dispose(): void {
    this.#renderer.dispose();
  }
}
