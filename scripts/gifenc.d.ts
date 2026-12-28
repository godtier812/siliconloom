/** The parts of gifenc 1.0.3 that are used here. The package has no types of its own. */
declare module "gifenc" {
  type Palette = number[][];
  type Format = "rgb565" | "rgb444" | "rgba4444";
  interface Encoder {
    writeFrame(
      pixels: Uint8Array,
      width: number,
      height: number,
      options?: {
        palette?: Palette;
        delay?: number;
        repeat?: number;
        transparent?: boolean;
        transparentIndex?: number;
        /** 1 keeps this picture where the next one is transparent. */
        dispose?: number;
      },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  }
  const gifenc: {
    GIFEncoder(): Encoder;
    quantize(pixels: Uint8Array, colors: number, options?: { format?: Format }): Palette;
    applyPalette(pixels: Uint8Array, palette: Palette, format?: Format): Uint8Array;
  };
  export default gifenc;
}
