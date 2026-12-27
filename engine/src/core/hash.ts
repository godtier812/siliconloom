/**
 * A fingerprint for results. Two results have the same hash only if they are the same to the last bit.
 *
 * Step 1, `toBytes`, writes a value as bytes in exactly one way. Step 2, `sha256`, is the standard
 * hash from FIPS 180-4, written here because the browser's own version is not part of the language.
 */

const BIG_ENDIAN = false; // the highest byte first (DataView asks "little-endian?")

// --- SHA-256 --------------------------------------------------------------------------------------

// The first 32 bits after the point of the square roots of the first 8 primes...
// prettier-ignore
const START = Int32Array.of(
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
);
// ...and of the cube roots of the first 64 primes.
// prettier-ignore
const ROUND_CONSTANTS = Int32Array.of(
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
);

const BLOCK = 64;
const schedule = new Int32Array(64);

function rotateRight(x: number, count: number): number {
  return (x >>> count) | (x << (32 - count));
}

/** Mixes the 64 bytes at `at` into the state. The names a to h come from the standard. */
function addBlock(state: Int32Array, view: DataView, at: number): void {
  for (let i = 0; i < 16; i++) schedule[i] = view.getInt32(at + 4 * i, BIG_ENDIAN);
  for (let i = 16; i < 64; i++) {
    const x = schedule[i - 15];
    const y = schedule[i - 2];
    const s0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
    const s1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
    schedule[i] = schedule[i - 16] + s0 + schedule[i - 7] + s1;
  }

  let [a, b, c, d, e, f, g, h] = state;
  for (let i = 0; i < 64; i++) {
    const sumE = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const choice = (e & f) ^ (~e & g);
    const t1 = (h + sumE + choice + ROUND_CONSTANTS[i] + schedule[i]) | 0;
    const sumA = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const majority = (a & b) ^ (a & c) ^ (b & c);
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + sumA + majority) | 0;
  }
  state[0] += a;
  state[1] += b;
  state[2] += c;
  state[3] += d;
  state[4] += e;
  state[5] += f;
  state[6] += g;
  state[7] += h;
}

/** A length given in bytes, written in bits as 8 bytes. SHA-256 ends with this. */
export function lengthInBits(byteCount: number): Uint8Array {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  // The length in bits can need more than 32 bits, so it is written in two halves.
  view.setUint32(0, Math.floor(byteCount / 536870912), BIG_ENDIAN); // 2^29 bytes are 2^32 bits
  view.setUint32(4, byteCount * 8, BIG_ENDIAN); // keeps the lower 32 bits
  return out;
}

/** The SHA-256 hash of some bytes, as 64 hex digits. */
export function sha256(bytes: Uint8Array): string {
  const state = START.slice();
  const whole = bytes.length - (bytes.length % BLOCK);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let at = 0; at < whole; at += BLOCK) addBlock(state, view, at);

  // The end: the bytes that are left, a 1 bit, zeros, and the length in bits as 64 bits.
  const left = bytes.length - whole;
  const end = new Uint8Array(left < BLOCK - 8 ? BLOCK : 2 * BLOCK);
  end.set(bytes.subarray(whole));
  end[left] = 0x80;
  end.set(lengthInBits(bytes.length), end.length - 8);
  const endView = new DataView(end.buffer);
  for (let at = 0; at < end.length; at += BLOCK) addBlock(state, endView, at);

  return Array.from(state, (word) => (word >>> 0).toString(16).padStart(8, "0")).join("");
}

// --- values as bytes ------------------------------------------------------------------------------

/** Raise this whenever the rules below change. Old and new hashes then differ on purpose. */
const FORMAT_VERSION = 1;

/**
 * The bytes are the format version (4 bytes), then the value. Every value starts with a 1-byte tag:
 *
 *   0 null, 1 false, 2 true
 *   3 number        its 64 bits
 *   4 text          length, then 2 bytes per UTF-16 unit
 *   5 list          length, then each value
 *   6 record        number of fields, then each field's name (length, characters) and value,
 *                   sorted by name
 *   7 Uint8Array    length, then 1 byte each
 *   8 Int32Array    length, then 4 bytes each
 *   9 Float64Array  length, then 8 bytes each
 *
 * Lengths take 4 bytes. Everything is written with the highest byte first.
 *
 * 0 and -0 differ, because their bits do. NaN is refused: it has many bit patterns, browsers may pick
 * different ones, and in a result it always means an earlier mistake.
 */
const TAG = {
  null: 0,
  false: 1,
  true: 2,
  number: 3,
  text: 4,
  list: 5,
  record: 6,
  uint8Array: 7,
  int32Array: 8,
  float64Array: 9,
} as const;

class ByteWriter {
  #bytes = new Uint8Array(1024);
  #view = new DataView(this.#bytes.buffer);
  #length = 0;
  /** Where in the value we are, such as ["gates", 3, "x"]. Used in error messages. */
  readonly path: (string | number)[] = [];

  /** Makes room for `count` more bytes and returns where they start. */
  #reserve(count: number): number {
    const at = this.#length;
    this.#length += count;
    if (this.#length > this.#bytes.length) {
      const bigger = new Uint8Array(Math.max(this.#length, 2 * this.#bytes.length));
      bigger.set(this.#bytes);
      this.#bytes = bigger;
      this.#view = new DataView(bigger.buffer);
    }
    return at;
  }

  byte(value: number): void {
    const at = this.#reserve(1);
    this.#bytes[at] = value;
  }

  uint32(value: number): void {
    const at = this.#reserve(4);
    this.#view.setUint32(at, value, BIG_ENDIAN);
  }

  double(value: number): void {
    if (Number.isNaN(value)) this.refuse("NaN has no single form in bits");
    const at = this.#reserve(8);
    this.#view.setFloat64(at, value, BIG_ENDIAN);
  }

  characters(text: string): void {
    this.uint32(text.length);
    const at = this.#reserve(2 * text.length);
    for (let i = 0; i < text.length; i++) {
      this.#view.setUint16(at + 2 * i, text.charCodeAt(i), BIG_ENDIAN);
    }
  }

  uint8s(values: Uint8Array): void {
    this.uint32(values.length);
    const at = this.#reserve(values.length);
    this.#bytes.set(values, at);
  }

  int32s(values: Int32Array): void {
    this.uint32(values.length);
    const at = this.#reserve(4 * values.length);
    for (let i = 0; i < values.length; i++) this.#view.setInt32(at + 4 * i, values[i], BIG_ENDIAN);
  }

  refuse(why: string): never {
    const place = this.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${part}`));
    const name = place.join("").replace(/^\./, "") || "the value";
    throw new TypeError(`Cannot hash ${name}: ${why}.`);
  }

  finish(): Uint8Array {
    return this.#bytes.slice(0, this.#length);
  }
}

function writeObject(writer: ByteWriter, value: object): void {
  const inside = (part: string | number, write: () => void): void => {
    writer.path.push(part);
    write();
    writer.path.pop();
  };

  if (Array.isArray(value)) {
    // A list's own keys are its positions and "length". Any other key would be left out silently.
    if (Reflect.ownKeys(value).length > value.length + 1) {
      writer.refuse("a list may not have fields besides its values");
    }
    writer.byte(TAG.list);
    writer.uint32(value.length);
    for (let i = 0; i < value.length; i++) {
      inside(i, () => {
        writeValue(writer, value[i]);
      });
    }
  } else if (value instanceof Uint8Array) {
    writer.byte(TAG.uint8Array);
    writer.uint8s(value);
  } else if (value instanceof Int32Array) {
    writer.byte(TAG.int32Array);
    writer.int32s(value);
  } else if (value instanceof Float64Array) {
    writer.byte(TAG.float64Array);
    writer.uint32(value.length);
    for (let i = 0; i < value.length; i++) {
      inside(i, () => {
        writer.double(value[i]);
      });
    }
  } else if ([Object.prototype, null].includes(Object.getPrototypeOf(value) as object | null)) {
    const fields = value as Record<string, unknown>;
    const names = Object.keys(fields).sort(); // by character code, never by language
    if (Reflect.ownKeys(fields).length > names.length) {
      writer.refuse("it has a hidden field or a symbol as a name, which would be left out");
    }
    writer.byte(TAG.record);
    writer.uint32(names.length);
    for (const name of names) {
      inside(name, () => {
        writer.characters(name);
        writeValue(writer, fields[name]);
      });
    }
  } else {
    writer.refuse(`a ${value.constructor.name} has no defined form`);
  }
}

function writeValue(writer: ByteWriter, value: unknown): void {
  switch (typeof value) {
    case "boolean":
      writer.byte(value ? TAG.true : TAG.false);
      break;
    case "number":
      writer.byte(TAG.number);
      writer.double(value);
      break;
    case "string":
      writer.byte(TAG.text);
      writer.characters(value);
      break;
    case "object":
      if (value === null) writer.byte(TAG.null);
      else writeObject(writer, value);
      break;
    default:
      writer.refuse(`${typeof value} has no defined form`);
  }
}

/** Writes plain data as bytes, in the one way described above. */
export function toBytes(value: unknown): Uint8Array {
  const writer = new ByteWriter();
  writer.uint32(FORMAT_VERSION);
  writeValue(writer, value);
  return writer.finish();
}

/** The hash of plain data, as 64 hex digits. */
export function hashOf(value: unknown): string {
  return sha256(toBytes(value));
}
