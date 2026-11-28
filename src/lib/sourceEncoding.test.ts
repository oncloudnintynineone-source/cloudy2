/**
 * Every source file in this repository is UTF-8, and this test keeps it that way.
 *
 * Why a test for encoding at all: a change once landed three comment lines whose
 * em dashes had been decoded as Latin-1 and re-encoded as UTF-8, twice over, so
 * the file read as mojibake while every gate stayed green. Encoding corruption is
 * invisible to a compiler, to a linter and to a test runner, because it only ever
 * lives inside comments and strings -- which is exactly why it needs a gate of its
 * own rather than the benefit of being noticed someday.
 *
 * The check is byte-level, never text-level, for two reasons. A text grep has to
 * decode first, and decoding is the thing under suspicion. And the byte pairs
 * below are the shapes a mis-decode produces; they cannot be written literally in
 * this file without the guard matching itself, so they are built from numbers and
 * described in prose instead. This file must stay pure ASCII apart from the one
 * correct em dash in the last test, which is the thing being detected.
 *
 * Scope is code, deliberately. Several long-standing Markdown files in the
 * repository already carry single-encoded dashes; widening this guard to them is
 * the follow-up to that cleanup, not a licence to ship a permanently red test.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

/** Directories whose source files must be clean UTF-8. */
const SOURCE_ROOTS = ["src", "tests"] as const;

/** Extensions checked inside those directories. */
const SOURCE_EXTENSIONS = [".ts", ".tsx"] as const;

interface Signature {
  /** How to name the offender in a failure message. */
  readonly label: string;
  readonly bytes: readonly number[];
}

/**
 * Byte sequences that only ever appear when UTF-8 has been decoded as a
 * single-byte code page and encoded again. Ordinary prose in this repository --
 * English, with em dashes, arrows and typographic quotes -- never produces them.
 */
const SIGNATURES: readonly Signature[] = [
  {
    // U+00C3, capital A with tilde. The leading character of every
    // double-encoded multi-byte sequence, and unused in this codebase.
    label: "C3 83 (U+00C3, leading character of a double-encoded sequence)",
    bytes: [0xc3, 0x83],
  },
  {
    // U+00E2 followed by U+201A: the first two characters of a mis-decoded
    // em dash, arrow or curly quote read as Windows-1252.
    label: "C3 A2 E2 82 AC (U+00E2 + U+201A, a single-encoded punctuation mark)",
    bytes: [0xc3, 0xa2, 0xe2, 0x82, 0xac],
  },
];

/**
 * The Unicode replacement character, which `readFileSync` silently substitutes
 * for bytes that are not valid UTF-8. Built from its code point so that this
 * file, which is itself under test, never contains a non-ASCII byte by accident.
 */
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(path));
    } else if (SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) {
      out.push(path);
    }
  }
  return out;
}

function indexOfSequence(buffer: Buffer, bytes: readonly number[]): number {
  const limit = buffer.length - bytes.length;
  outer: for (let start = 0; start <= limit; start++) {
    for (let offset = 0; offset < bytes.length; offset++) {
      if (buffer[start + offset] !== bytes[offset]) continue outer;
    }
    return start;
  }
  return -1;
}

/** Every way this file could be something other than clean UTF-8. */
function defects(path: string): string[] {
  const buffer = readFileSync(join(ROOT, path));
  const found: string[] = [];
  for (const signature of SIGNATURES) {
    const at = indexOfSequence(buffer, signature.bytes);
    if (at !== -1) {
      found.push(`${signature.label} at byte ${at}`);
    }
  }
  if (buffer.toString("utf8").includes(REPLACEMENT_CHAR)) {
    found.push("the Unicode replacement character, i.e. bytes that are not valid UTF-8");
  }
  return found;
}

/**
 * Re-encode a buffer as if a Windows-1252 reader had decoded it.
 *
 * This is the exact operation that produces the corruption above, so the last
 * test can manufacture a genuine sample instead of an imitation. Latin-1 will
 * not do: the damage begins in the 0x80-0x9F range, where Windows-1252 puts
 * punctuation and Latin-1 puts control characters.
 */
const CP1252_C1 = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008d,
  0x017d, 0x008f, 0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x009d, 0x017e, 0x0178,
];

function misdecode(bytes: Buffer): Buffer {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte < 0x80 || byte >= 0xa0 ? byte : CP1252_C1[byte - 0x80]);
  }
  return Buffer.from(text, "utf8");
}

describe("source file encoding", () => {
  const files = SOURCE_ROOTS.flatMap(walk);

  it("walks the source tree it claims to", () => {
    // Guards the guard: a wrong root or extension would make every assertion
    // below vacuously true.
    expect(files.length).toBeGreaterThan(100);
    expect(files.some((file) => file.endsWith("sourceEncoding.test.ts"))).toBe(true);
  });

  it("is clean UTF-8 in every source file", () => {
    const broken = files.flatMap((file) => {
      const problems = defects(file);
      return problems.length > 0 ? [`${file}: ${problems.join("; ")}`] : [];
    });
    expect(broken).toEqual([]);
  });

  it("catches the corruption it exists to catch", () => {
    // A guard that has never failed is not evidence of anything. Feed it the
    // real thing: an em dash mis-decoded once and then twice, which is how both
    // defects this test has already caught were actually made.
    const emDash = Buffer.from([0xe2, 0x80, 0x94]);
    const once = misdecode(emDash);
    const twice = misdecode(once);
    expect(indexOfSequence(once, SIGNATURES[1].bytes)).toBeGreaterThan(-1);
    expect(indexOfSequence(twice, SIGNATURES[0].bytes)).toBeGreaterThan(-1);
  });
});
