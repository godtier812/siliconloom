/** Drawing that every page with a replay needs. */

/** The part of the page that a canvas covers, in the units the layout uses. */
export interface Area {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Real screen pixels per layout unit, such as 3 on many phones. */
  density: number;
}

/** Gives a canvas one pixel for every real screen pixel, and clears it. */
export function prepare(canvas: HTMLCanvasElement): Area {
  const { clientWidth: width, clientHeight: height } = canvas;
  const density = window.devicePixelRatio;
  const [across, down] = [Math.round(width * density), Math.round(height * density)];
  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
  }
  const context = canvas.getContext("2d")!;
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height, density };
}

/** Draws a hash as a woven square: an upright stitch for every 1, and a flat one for every 0. */
export function drawHash(
  canvas: HTMLCanvasElement,
  hash: string,
  colors: { text: string; quiet: string },
): void {
  const { context, width } = prepare(canvas);
  const bits = [...hash].flatMap((digit) => [...parseInt(digit, 16).toString(2).padStart(4, "0")]);
  const perRow = Math.sqrt(bits.length);
  const size = width / perRow;
  for (const [i, bit] of bits.entries()) {
    const [x, y] = [(i % perRow) * size, Math.floor(i / perRow) * size];
    context.fillStyle = bit === "1" ? colors.text : colors.quiet;
    context.beginPath();
    if (bit === "1") context.roundRect(x + size * 0.22, y + 0.2, size * 0.56, size - 0.4, 1.6);
    else context.roundRect(x + 0.2, y + size * 0.22, size - 0.4, size * 0.56, 1.6);
    context.fill();
  }
}
