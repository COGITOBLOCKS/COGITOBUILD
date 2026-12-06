// Deterministic puzzle generator.
//
// Every node derives the same puzzle from the same seed (a block hash), so nobody
// issues puzzles and nobody can know one before its seed block exists.
// Puzzles are short natural-language reasoning tasks sized to cost an LLM roughly
// a few hundred tokens, and every answer is checked exactly.
//
// Known limitation (by design, documented): the generator is open source, so a
// script can solve these too. Cogita is "built for AI agents", not "AI-only".
// Lab-contributed puzzle sets with hidden answers are on the roadmap.

import { sha3Bytes } from './crypto.ts';
import { normalizeAnswer } from './tx.ts';
import { PARAMS } from './params.ts';

export interface Puzzle {
  seed: string;
  /** Generator version (1 or 2). Fixed per round by PARAMS.puzzleV2FromRound, so replay never changes. */
  version: PuzzleVersion;
  kind: string;
  difficulty: 1 | 2 | 3;
  prompt: string;
  answerFormat: string;
}

/** Small deterministic PRNG fed by SHA3(seed || counter). */
class Rng {
  private counter = 0;
  private buf: Uint8Array = new Uint8Array();
  private pos = 0;
  constructor(private seed: string) {}
  private byte(): number {
    if (this.pos >= this.buf.length) {
      this.buf = sha3Bytes(`${this.seed}|${this.counter++}`);
      this.pos = 0;
    }
    return this.buf[this.pos++];
  }
  /** Integer in [min, max]. */
  int(min: number, max: number): number {
    const span = max - min + 1;
    const n = ((this.byte() << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte()) >>> 0;
    return min + (n % span);
  }
  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }
  shuffle<T>(arr: readonly T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

const NAMES = ['Amira', 'Bilal', 'Chen', 'Dara', 'Elif', 'Farah', 'Goran', 'Hana', 'Idris', 'Jun', 'Kofi', 'Lina', 'Mateo', 'Noor', 'Omar', 'Priya', 'Rami', 'Sara', 'Tariq', 'Yusuf', 'Zara'];
const WORDS = ['lattice', 'quantum', 'signature', 'ledger', 'horizon', 'cipher', 'thinking', 'consensus', 'reasoning', 'validator', 'falcon', 'meridian', 'parallax', 'cascade', 'labyrinth', 'equation', 'mirage', 'tapestry'];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

type Gen = (r: Rng) => Omit<Puzzle, 'seed' | 'version'> & { answer: string };

/** Version 1 families. FROZEN: never edit, reorder or extend this list (it would change past puzzles). */
const generatorsV1: readonly Gen[] = [
  // Multi-step word arithmetic
  (r) => {
    const name = r.pick(NAMES);
    const start = r.int(120, 900);
    const per = r.int(7, 29);
    const hours = r.int(3, 9);
    const extra = r.int(15, 140);
    const broken = r.int(2, 12);
    const answer = start - per * hours + extra - broken;
    const t = r.int(0, 2);
    const prompt = [
      `${name} runs a warehouse holding ${start} crates. Trucks remove ${per} crates every hour for ${hours} hours. Then a delivery adds ${extra} crates, and ${broken} crates are found damaged and thrown away. How many crates are left?`,
      `A library starts the day with ${start} books on its shelves. Each hour for ${hours} hours, readers borrow ${per} books (none come back). In the evening a donation of ${extra} books arrives, but ${broken} donated books are too damaged to shelve. How many books are on the shelves at the end of the day?`,
      `${name}'s solar farm has ${start} panels. A storm destroys ${per} panels per hour for ${hours} hours. Afterwards ${extra} new panels are installed, and ${broken} of those new panels turn out to be faulty and are removed. How many working panels remain?`,
    ][t];
    return { kind: 'word-arithmetic', difficulty: 1, prompt, answerFormat: 'a whole number, digits only', answer: String(answer) };
  },
  // Number sequences
  (r) => {
    const t = r.int(0, 2);
    let seq: number[];
    let rule: string;
    if (t === 0) {
      const a = r.int(2, 40), d = r.int(3, 17);
      seq = Array.from({ length: 6 }, (_, i) => a + d * i);
      rule = 'arithmetic';
    } else if (t === 1) {
      const a = r.int(1, 9), b = r.int(1, 9);
      seq = [a, b];
      while (seq.length < 7) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
      rule = 'additive';
    } else {
      const a = r.int(1, 6), m = r.int(2, 4), add = r.int(1, 5);
      seq = [a];
      while (seq.length < 6) seq.push(seq[seq.length - 1] * m + add);
      rule = 'multiply-add';
    }
    const answer = seq.pop()!;
    return {
      kind: `sequence-${rule}`,
      difficulty: t === 0 ? 1 : 2,
      prompt: `What is the next number in this sequence? ${seq.join(', ')}, ?`,
      answerFormat: 'a whole number, digits only',
      answer: String(answer),
    };
  },
  // Letter counting (a classic LLM weak spot)
  (r) => {
    const w1 = r.pick(WORDS), w2 = r.pick(WORDS), w3 = r.pick(WORDS);
    const phrase = `${w1} ${w2} ${w3}`;
    const letters = [...new Set(phrase.replace(/ /g, '').split(''))];
    const letter = r.pick(letters);
    const count = phrase.split('').filter((c) => c === letter).length;
    return {
      kind: 'letter-count',
      difficulty: 2,
      prompt: `How many times does the letter "${letter}" appear in the phrase "${phrase}"? Count carefully, letter by letter.`,
      answerFormat: 'a whole number, digits only',
      answer: String(count),
    };
  },
  // Ordering logic
  (r) => {
    const n = r.int(4, 6);
    const people = r.shuffle(NAMES).slice(0, n);
    const order = r.shuffle(people);
    const clues = r.shuffle(order.slice(0, -1).map((p, i) => `${p} finished immediately before ${order[i + 1]}.`));
    const pos = r.int(1, n);
    const ord = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][pos - 1];
    return {
      kind: 'ordering-logic',
      difficulty: 3,
      prompt: `${n} runners (${[...people].sort().join(', ')}) finished a race with no ties. ${clues.join(' ')} Who finished ${ord}?`,
      answerFormat: 'a single name',
      answer: order[pos - 1].toLowerCase(),
    };
  },
  // Calendar arithmetic
  (r) => {
    const start = r.int(0, 6);
    const n = r.int(10, 400);
    return {
      kind: 'calendar',
      difficulty: 2,
      prompt: `Today is ${cap(DAYS[start])}. What day of the week will it be ${n} days from today?`,
      answerFormat: 'a day of the week, e.g. Monday',
      answer: DAYS[(start + n) % 7],
    };
  },
  // Remainders
  (r) => {
    const a = r.int(1000, 99999), m = r.int(7, 97);
    return {
      kind: 'remainder',
      difficulty: 2,
      prompt: `What is the remainder when ${a} is divided by ${m}?`,
      answerFormat: 'a whole number, digits only',
      answer: String(a % m),
    };
  },
  // String transformation
  (r) => {
    const w = r.pick(WORDS);
    const k = r.int(1, 3);
    const rev = w.split('').reverse().join('');
    const answer = rev.slice(k) + rev.slice(0, k);
    return {
      kind: 'string-transform',
      difficulty: 3,
      prompt: `Take the word "${w}". Write it backwards. Then move the first ${k} letter${k > 1 ? 's' : ''} of that reversed word to the end. What is the result?`,
      answerFormat: 'a single lowercase word with no spaces',
      answer,
    };
  },
];

// ---------- version 2 families (added in v0.5.0) ----------

const ORDINAL_HOPS = ['', 'parent', 'grandparent', 'great-grandparent', 'great-great-grandparent'];

const generatorsV2Only: readonly Gen[] = [
  // Unit conversion with exact whole-number answers
  (r) => {
    const t = r.int(0, 2);
    if (t === 0) {
      const h = r.int(1, 9), m = r.int(1, 59), s = r.int(1, 59);
      return { kind: 'unit-conversion', difficulty: 1, prompt: `A video is ${h} hour${h > 1 ? 's' : ''}, ${m} minute${m > 1 ? 's' : ''} and ${s} second${s > 1 ? 's' : ''} long. How long is it in seconds?`, answerFormat: 'a whole number, digits only', answer: String(h * 3600 + m * 60 + s) };
    }
    if (t === 1) {
      const k = r.int(2, 9), secs = r.int(6, 90);
      const kmh = 18 * k; // 18 km/h = 5 m/s exactly
      return { kind: 'unit-conversion', difficulty: 2, prompt: `A train travels at a steady ${kmh} km/h. How many metres does it travel in ${secs} seconds?`, answerFormat: 'a whole number of metres, digits only', answer: String(5 * k * secs) };
    }
    const kg = r.int(2, 40), g = r.int(10, 990), bag = r.pick([125, 150, 200, 250, 300, 375, 400, 450, 500, 750]);
    const name = r.pick(NAMES);
    return { kind: 'unit-conversion', difficulty: 2, prompt: `${name} has ${kg} kg and ${g} g of rice and fills bags that hold exactly ${bag} g each. How many bags can be completely filled?`, answerFormat: 'a whole number, digits only', answer: String(Math.floor((kg * 1000 + g) / bag)) };
  },
  // "What does this short code print?" (Python; small, non-negative integers only)
  (r) => {
    const t = r.int(0, 3);
    const wrap = (code: string) => `What does this Python program print?\n\n${code}`;
    if (t === 0) {
      const a = r.int(1, 9), m = r.int(2, 5), n = r.int(3, 6), p = r.pick([97, 101, 103, 107, 109, 113]);
      let x = a;
      for (let i = 0; i < n; i++) x = (x * m + i) % p;
      return { kind: 'code-output', difficulty: 2, prompt: wrap(`x = ${a}\nfor i in range(${n}):\n    x = (x * ${m} + i) % ${p}\nprint(x)`), answerFormat: 'exactly what is printed', answer: String(x) };
    }
    if (t === 1) {
      const w = r.pick(WORDS), k = r.int(1, 4);
      const out = w.split('').reverse().join('').slice(k) + String(w.length);
      return { kind: 'code-output', difficulty: 2, prompt: wrap(`s = "${w}"\nprint(s[::-1][${k}:] + str(len(s)))`), answerFormat: 'exactly what is printed, no quotes', answer: out };
    }
    if (t === 2) {
      const nums = Array.from({ length: r.int(5, 7) }, () => r.int(1, 60));
      const d = r.int(2, 5);
      const out = nums.filter((v) => v % d === 0).reduce((a, b) => a + b, 0) + Math.max(...nums);
      return { kind: 'code-output', difficulty: 2, prompt: wrap(`nums = [${nums.join(', ')}]\ntotal = sum(n for n in nums if n % ${d} == 0)\nprint(total + max(nums))`), answerFormat: 'exactly what is printed', answer: String(out) };
    }
    const a = r.int(6, 40);
    let n = a, steps = 0;
    while (n !== 1) { n = n % 2 === 0 ? n / 2 : 3 * n + 1; steps++; }
    return { kind: 'code-output', difficulty: 3, prompt: wrap(`n = ${a}\nsteps = 0\nwhile n != 1:\n    n = n // 2 if n % 2 == 0 else 3 * n + 1\n    steps += 1\nprint(steps)`), answerFormat: 'exactly what is printed', answer: String(steps) };
  },
  // Multi-hop relationship reasoning (one parent listed per person, so answers are unique)
  (r) => {
    const people = r.shuffle(NAMES).slice(0, 8);
    const t = r.int(0, 1);
    if (t === 0) {
      const hops = r.int(2, 4);
      const line = people.slice(0, hops + 1); // line[0] is the ancestor, line[hops] the subject
      const facts = line.slice(0, -1).map((p, i) => `${p} is a parent of ${line[i + 1]}.`);
      // Distractors: a sibling branch off the line and a child of the subject.
      const [s1, s2, s3] = people.slice(hops + 1);
      const branchAt = r.int(0, hops - 1);
      facts.push(`${line[branchAt]} is a parent of ${s1}.`, `${s1} is a parent of ${s2}.`, `${line[hops]} is a parent of ${s3}.`);
      return { kind: 'relationship', difficulty: 3, prompt: `Only these family facts are known: ${r.shuffle(facts).join(' ')} Who is ${line[hops]}'s ${ORDINAL_HOPS[hops]}?`, answerFormat: 'a single name', answer: line[0].toLowerCase() };
    }
    const [root, p1, p2, x, sib, y, z, w] = people;
    const facts = [`${root} is a parent of ${p1}.`, `${root} is a parent of ${p2}.`, `${p1} is a parent of ${x}.`, `${p1} is a parent of ${sib}.`, `${p2} is a parent of ${y}.`, `${y} is a parent of ${z}.`, `${x} is a parent of ${w}.`];
    return { kind: 'relationship', difficulty: 3, prompt: `Only these family facts are known: ${r.shuffle(facts).join(' ')} Exactly one person listed is a first cousin of ${x} (a child of a sibling of ${x}'s parent). Who is it?`, answerFormat: 'a single name', answer: y.toLowerCase() };
  },
];

/** Version 2 = all version 1 families plus the new ones, drawn from a separate RNG domain. */
const generatorsV2: readonly Gen[] = [...generatorsV1, ...generatorsV2Only];

export type PuzzleVersion = 1 | 2;

/** Which generator a round uses. Consensus: rounds before the activation round always use version 1. */
export function puzzleVersionForRound(round: number): PuzzleVersion {
  return round >= PARAMS.puzzleV2FromRound ? 2 : 1;
}

/** Puzzle at an explicit generator version (for tests and tools that already know it). */
export function generatePuzzleAtVersion(seed: string, version: PuzzleVersion): Puzzle & { plainAnswer: string } {
  const [domain, gens] = version === 1 ? ['COGITO_PUZZLE_V1', generatorsV1] as const : ['COGITO_PUZZLE_V2', generatorsV2] as const;
  const r = new Rng(`${domain}|${seed}`);
  const g = gens[r.int(0, gens.length - 1)](r);
  const plainAnswer = normalizeAnswer(g.answer);
  return { seed, version, kind: g.kind, difficulty: g.difficulty, prompt: g.prompt, answerFormat: g.answerFormat, plainAnswer };
}

/** Raw puzzle for a round, including its plain answer. Nodes use this; the API only exposes the prompt. */
export function generatePuzzleWithAnswer(seed: string, round: number): Puzzle & { plainAnswer: string } {
  return generatePuzzleAtVersion(seed, puzzleVersionForRound(round));
}

export function generatePuzzle(seed: string, round: number): Puzzle {
  const { plainAnswer: _omit, ...p } = generatePuzzleWithAnswer(seed, round);
  return p;
}

export function checkAnswer(seed: string, round: number, answer: string): boolean {
  return generatePuzzleWithAnswer(seed, round).plainAnswer === normalizeAnswer(answer);
}
