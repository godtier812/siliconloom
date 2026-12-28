/**
 * A soft light around the wires. It falls on the floor and the gates and lies behind all metal, so every wire
 * keeps exactly the color of its layer.
 */
import {
  AdditiveBlending,
  Camera,
  HalfFloatType,
  type InstancedBufferGeometry,
  type IUniform,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import * as shaders from "./shaders.ts";

/**
 * The light is worked out on small pictures, so it looks the same and costs the same on every screen. It spreads
 * twice: closely around the wires, and from there widely, where far fewer rows are enough.
 */
const CLOSE = { rows: 360, reach: 2 };
const WIDE = { rows: 90, reach: 2.5 };

export class Glow {
  /** Shows the light. It belongs between what lies behind the wires and the metal. */
  readonly sheet: Mesh;
  readonly #renderer: WebGLRenderer;
  /** The wires alone. Each layer has a color channel of its own, so that their light stays apart. */
  readonly #wires = new Scene();
  readonly #lamps = new WebGLRenderTarget(1, CLOSE.rows, { samples: 4 });
  /** Pairs of pictures: the light after it has spread sideways, and then up and down as well. */
  readonly #close: readonly WebGLRenderTarget[];
  readonly #wide: readonly WebGLRenderTarget[];
  readonly #blur = new Scene();
  readonly #camera = new Camera();
  readonly #step = { uPicture: { value: null as Texture | null }, uStep: { value: new Vector2() } };

  constructor(
    renderer: WebGLRenderer,
    wires: InstancedBufferGeometry,
    shared: Record<string, IUniform>,
  ) {
    this.#renderer = renderer;
    // Weak light needs finer steps than the 256 of a usual picture. Few devices cannot do that.
    const type = renderer.extensions.has("EXT_color_buffer_float")
      ? HalfFloatType
      : UnsignedByteType;
    [this.#close, this.#wide] = [CLOSE, WIDE].map(({ rows }) =>
      [1, 2].map(() => new WebGLRenderTarget(1, rows, { type, depthBuffer: false })),
    );

    const { vertex, fragment } = shaders.lamp;
    const lamp = { uniforms: shared, vertexShader: vertex, fragmentShader: fragment };
    this.#wires.add(everywhere(wires, new ShaderMaterial(lamp)));
    const plane = new PlaneGeometry(2, 2);
    this.#blur.add(everywhere(plane, sheetOf(shaders.blur, this.#step)));
    const light = sheetOf(shaders.light, {
      uColors: shared["uColors"],
      uClose: { value: this.#close[1].texture },
      uWide: { value: this.#wide[1].texture },
    });
    light.blending = AdditiveBlending;
    this.sheet = everywhere(plane, light);
  }

  resize(aspect: number): void {
    for (const target of [this.#lamps, ...this.#close, ...this.#wide]) {
      target.setSize(Math.max(1, Math.round(target.height * aspect)), target.height);
    }
  }

  /** Works out the light of this moment. The sheet then shows it. */
  draw(camera: Camera): void {
    this.#renderer.setClearColor(0, 0); // each time, because a card that dropped everything forgets it
    this.#renderer.setRenderTarget(this.#lamps);
    this.#renderer.render(this.#wires, camera);
    this.#spread(this.#lamps, this.#close, CLOSE.reach);
    this.#spread(this.#close[1], this.#wide, WIDE.reach);
    this.#renderer.setRenderTarget(null);
  }

  /** Spreads the light of a picture, first sideways and then up and down. */
  #spread(
    from: WebGLRenderTarget,
    [half, whole]: readonly WebGLRenderTarget[],
    reach: number,
  ): void {
    const { uPicture, uStep } = this.#step;
    for (const [source, target, x, y] of [
      [from, half, reach / half.width, 0],
      [half, whole, 0, reach / half.height],
    ] as const) {
      uPicture.value = source.texture;
      uStep.value.set(x, y);
      this.#renderer.setRenderTarget(target);
      this.#renderer.render(this.#blur, this.#camera);
    }
  }
}

/** The graphics card puts these shapes in their places, so nothing else can know whether they are in view. */
function everywhere(geometry: PlaneGeometry | InstancedBufferGeometry, material: ShaderMaterial) {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** A material that covers the whole picture. */
function sheetOf(
  { vertex, fragment }: { vertex: string; fragment: string },
  uniforms: Record<string, IUniform>,
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
  });
}
