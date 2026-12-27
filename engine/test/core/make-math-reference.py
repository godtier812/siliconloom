"""Makes math-reference.json, the table of correct answers for exp, log, sin and cos, and
math-switches.json, a second table for the places where a function switches its method.

It never runs our own code. Every answer is worked out twice, by unrelated methods, and the script
stops if they disagree:
  1. mpmath with 400-bit numbers.
  2. Python's decimal module with 130 digits. It has its own exp and ln. Sine and cosine are summed
     here from their Taylor series, with pi from Machin's formula.

Run it from the project root:
  python3 -m venv /tmp/reference && /tmp/reference/bin/pip install mpmath==1.4.1
  /tmp/reference/bin/python engine/test/core/make-math-reference.py

Each row is: the input's 64 bits, the bits of the double nearest to the true answer, and how far the
true answer lies from that double, in units of the double's last digit. Bits are written in hex with
the highest byte first.
"""

import json
import math
import random
import struct
from decimal import MAX_EMAX, MIN_EMIN, Decimal, getcontext
from pathlib import Path

import mpmath
from mpmath import mp, mpf

assert mpmath.__version__ == "1.4.1", "use the version that made the saved table"
mp.prec = 400
getcontext().prec = 130
getcontext().Emax, getcontext().Emin = MAX_EMAX, MIN_EMIN

RANDOM_INPUTS = 800  # per function
MAX_ANGLE = 2.0**19
LN2 = 0.6931471805599453

# The worst inputs for our functions, found on December 25, 2026 by comparing eleven million random
# inputs per function with MPFR 4.2.2, a third high-precision tool.
HARD = {
    "exp": """
        400e877580d10cfa 4085961a8f9d3c82 40039e5064006400 4050607067b63a30
        bff09213440eeea6 c071b1e50ed90fa7 c07d00f65199ba1d 407b66f2fa0e2e10
        4072e9575d84801c c0788a9214af8635 c0640e7a3ff206ec c084ef24b6fbac7f
    """.split(),
    "log": """
        3ff45d082a6c3f85 3ff47b0feeb69c71 3ff47564a7a5c733 3ff6f3ea7319d8d1
        3ff4605d850be15f 3ff93bfd81fca44f 3ff488004f69190d 3ff46ec00fc94c8d
        3ff469332496ebe1 3ff48b3b8d550f41 3ff480955d2bfc51 3ff47052556e00a5
    """.split(),
    "sin": """
        411ea916156efc80 3feb10712dd9b490 4002644865e349b8 3fe9e8a76bb8b1e8
        c11842b836842ffc bfe9d6baf62470f0 411729b1dae8d66c c00fb67bf03cce62
        bfea4249cbbfd700 3feb160527154af8 3fe9cb21e284a660 c094f2aebb07f2c2
    """.split(),
    "cos": """
        c0feffd00a79e2d8 411f97e521e89576 40e5f9814297a080 c102659df118e388
        3fe88ef6b3f65d78 411d9f7909acbcde c0ebc48ae2f1a0c0 40f2553214e57088
        c051778644a58680 c10895f5ff915bcc c02de3ee50b7031c c0da63ce8b16fca0
    """.split(),
}

# log computes numbers close to the square root of 2 in another way. That range starts at the numbers
# whose upper digits are 6147a and ends at those with 6b851. In Sun's original both ends belong to it.
# Both ways are off by less than one unit, so a limit on the error cannot tell them apart. For these
# inputs, found on December 27, 2026, only the way for numbers close to the root gives the nearest
# double. The first eight are at the lower end, and the others are at the upper end.
LOG_ENDS = """
    3fe6147aeab7711b 3ff6147a58b1a01d 3ff6147a0b0dcba5 3fe6147acf871313
    3ff6147a7ebbdf69 3fe6147a3a2b3ddf 3ff6147aa29b76bd 3ff6147a76887d15
    3ff6b851b92279c5 3ff6b8516a8ff3c5 3ff6b851e14df51d 3ff6b851ae814fd5
    3ff6b851fd9ed3fd 3ff6b851714fd5a5 3ff6b851ef933755 3ff6b85132e2392d
""".split()


def bits(x: float) -> str:
    return struct.pack(">d", x).hex()


def from_bits(text: str) -> float:
    return struct.unpack(">d", bytes.fromhex(text.replace(" ", "")))[0]


def around(x: float) -> list[float]:
    """x and the doubles just below and above it."""
    return [math.nextafter(x, -math.inf), x, math.nextafter(x, math.inf)]


def spread(rng: random.Random, low: int, high: int) -> float:
    """A random size from 2^low to 2^high, with every power of two equally likely."""
    return math.ldexp(rng.uniform(1, 2), rng.randrange(low, high))


def both_signs(xs: list[float]) -> list[float]:
    return [s * x for x in xs for s in (1.0, -1.0)]


def nearest_double(value: mpf) -> float:
    """Rounds once, also for results below 2^-1022, where doubles have fewer digits."""
    if value == 0:
        return 0.0
    exponent = max(int(mpmath.floor(mpmath.log(abs(value), 2))) - 52, -1074)
    return math.ldexp(int(mpmath.nint(mpmath.ldexp(value, -exponent))), exponent)


# --- the second method -----------------------------------------------------------------------------


def arctan_inverse(n: int) -> Decimal:
    total = term = Decimal(1) / n
    k = 1
    while abs(term) > Decimal(10) ** -135:
        term /= -n * n
        k += 2
        total += term / k
    return total


PI = 4 * (4 * arctan_inverse(5) - arctan_inverse(239))


def taylor(x: Decimal, term: Decimal, k: int) -> Decimal:
    total = term
    while term != 0 and abs(term) > abs(total) * Decimal(10) ** -125:
        term *= -x * x / ((k + 1) * (k + 2))
        k += 2
        total += term
    return total


def turn(x: float) -> Decimal:
    exact = Decimal(x)
    return exact - (exact / (2 * PI)).to_integral_value() * 2 * PI


SECOND = {
    "exp": lambda x: Decimal(x).exp(),
    "log": lambda x: Decimal(x).ln(),
    "sin": lambda x: taylor(turn(x), turn(x), 1),
    "cos": lambda x: taylor(turn(x), Decimal(1), 0),
}
FIRST = {"exp": mpmath.exp, "log": mpmath.log, "sin": mpmath.sin, "cos": mpmath.cos}

# --- inputs ----------------------------------------------------------------------------------------


def exp_inputs(rng: random.Random) -> list[float]:
    largest = from_bits("40862e42 fefa39ef")  # the last input whose result fits in a double
    smallest = from_bits("c0874910 d52d3051")  # the last input whose result is not 0
    xs = [largest, math.nextafter(largest, 0), smallest, math.nextafter(smallest, 0)]
    xs += [math.nextafter(smallest, -math.inf), -745.2, -746.0, -800.0, -1e300, -1.7976931348623157e308]
    xs += both_signs([0.0, 5e-324, 2.0**-1022, 2.0**-60, 1.0, 10.0, 100.0, 700.0])
    xs += both_signs(around(from_bits("3e300000 00000000")))  # 2^-28: 1 + x is enough below this
    xs += both_signs(around(from_bits("3fd62e43 00000000")))  # above this, ln 2 is taken out
    xs += around(-1021.5 * LN2) + around(-1022 * LN2)  # results lose digits below 2^-1022
    for n in [-1074, -1000, -100, -3, -2, -1, 0, 1, 2, 3, 100, 1000, 1023]:
        xs += around((n + 0.5) * LN2)  # the power of two changes here
    xs += [rng.uniform(-745, 709.7) for _ in range(RANDOM_INPUTS // 2)]
    xs += [rng.uniform(-2, 2) for _ in range(RANDOM_INPUTS // 4)]
    xs += [rng.choice([1, -1]) * spread(rng, -60, 9) for _ in range(RANDOM_INPUTS // 4)]
    return xs


def log_inputs(rng: random.Random) -> list[float]:
    xs = [5e-324, 1e-320, 1.7976931348623157e308, 0.1, 0.5, 2.0, 3.0, math.e, 10.0, 1e10, 1e-10]
    xs += around(2.0**-1022) + around(1.0) + [2.0**k for k in (-1074, -1000, -1, 1, 10, 1023)]
    for scale in (1.0, 2.0**-700, 0.25, 8.0, 2.0**600):
        for switch in ("3feffffe", "3ff00001", "3ff6147a", "3ff6a09c", "3ff6b852"):
            xs += [scale * x for x in around(from_bits(switch + "00000000"))]
    xs += [from_bits(f"{rng.randrange(1, 0x7FF0000000000000):016x}") for _ in range(RANDOM_INPUTS // 2)]
    xs += [rng.uniform(0.5, 2) for _ in range(RANDOM_INPUTS // 4)]
    xs += [1 + rng.choice([1, -1]) * spread(rng, -50, -1) for _ in range(RANDOM_INPUTS // 4)]
    return xs


def angle_inputs(rng: random.Random) -> list[float]:
    xs = both_signs([0.0, 5e-324, 2.0**-1022, 2.0**-60, 1.0, 2.0, 3.0, 100.0, 1e5])
    xs += both_signs([MAX_ANGLE, math.nextafter(MAX_ANGLE, 0)])
    xs += both_signs(around(from_bits("3e400000 00000000")))  # 2^-27: x itself is enough below this
    xs += both_signs(around(from_bits("3fe921fc 00000000")))  # above this, pi/2 is taken out
    for k in range(1, 21):
        xs += both_signs(around(k * math.pi / 4))
    # The angles closest to a multiple of pi/2, where nearly all leading digits cancel.
    quarter = mpmath.pi / 2
    near = [(abs(mpf(float(k * quarter)) / (k * quarter) - 1), k) for k in range(1, int(MAX_ANGLE / quarter))]
    xs += [float(k * quarter) for _, k in sorted(near)[:60]]
    xs += [rng.uniform(-MAX_ANGLE, MAX_ANGLE) for _ in range(RANDOM_INPUTS // 2)]
    xs += [rng.uniform(-10, 10) for _ in range(RANDOM_INPUTS // 4)]
    xs += [rng.choice([1, -1]) * spread(rng, -40, 19) for _ in range(RANDOM_INPUTS // 4)]
    return xs


def angles_near_quarter_turns(rng: random.Random) -> list[float]:
    """Angles close to a multiple of pi/2. Taking out the multiple cancels about `lost` binary digits,
    from a few up to nearly all of them. Sine and cosine switch to more digits of pi on the way."""
    quarter = mpmath.pi / 2
    xs = []
    for lost in range(8, 53):
        for _ in range(6):
            multiple = rng.randrange(1, int(MAX_ANGLE / quarter)) * quarter
            distance = multiple * mpf(2) ** -lost * mpf(rng.uniform(0.5, 1))
            xs.append(rng.choice([1, -1]) * float(multiple + rng.choice([1, -1]) * distance))
    return xs


INPUTS = {"exp": exp_inputs, "log": log_inputs, "sin": angle_inputs, "cos": angle_inputs}


def row(name: str, x: float) -> str:
    exact = mpf(x)
    true = FIRST[name](exact)
    nearest = nearest_double(true)
    if nearest == 0 and math.copysign(1, x) < 0 and name == "sin":
        nearest = -0.0
    unit = math.ulp(nearest)
    offset = (true - mpf(nearest)) / mpf(unit)
    if abs(offset) < mpf(2) ** -100:
        offset = mpf(0)  # exp(-1e300) has an exponent too large for decimal to hold
    second = (SECOND[name](x) - Decimal(nearest)) / Decimal(unit)
    assert abs(offset) <= 0.5, (name, x, offset)
    assert abs(Decimal(mpmath.nstr(offset, 30)) - second) < Decimal("1e-20"), (name, x, offset, second)
    return f"{bits(x)} {bits(nearest)} {float(offset):.6f}"


def save(file: str, columns: dict[str, list[float]]) -> None:
    table: dict[str, object] = {
        "about": "Correct answers made by make-math-reference.py. Do not edit by hand.",
        "columns": "input bits, nearest double to the true answer, true answer minus that double in units of its last digit",
    }
    for name, inputs in columns.items():
        unique = dict.fromkeys(bits(x) for x in inputs)
        table[name] = [row(name, from_bits(text)) for text in unique]
        print(file, name, len(unique), "rows")
    Path(__file__).with_name(file).write_text(json.dumps(table, indent=2) + "\n", encoding="utf-8")


save(
    "math-reference.json",
    {
        name: [from_bits(text) for text in HARD[name]] + make(random.Random(f"siliconloom {name}"))
        for name, make in INPUTS.items()
    },
)
# A table of its own, because the results in engine/test/expected/ belong to the inputs of the first.
near = angles_near_quarter_turns(random.Random("siliconloom near"))
save("math-switches.json", {"log": [from_bits(text) for text in LOG_ENDS], "sin": near, "cos": near})
