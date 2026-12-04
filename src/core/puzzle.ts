// Deterministic puzzle generator.
//
// Every node derives the same puzzle from the same seed (a block hash), so nobody
// issues puzzles and nobody can know one before its seed block exists.
// Puzzles are short natural-language reasoning tasks sized to cost an LLM roughly
// a few hundred tokens, and every answer is checked exactly.
//
// Known limitation (by design, documented): the generator is open source, so a
// script can solve these too. Cogito is "built for AI agents", not "AI-only".
// Lab-contributed puzzle sets with hidden answers are on the roadmap.

import { sha3Bytes } from './crypto.ts';
import { normalizeAnswer } from './tx.ts';

export interface Puzzle {
  seed: string;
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

type Gen = (r: Rng) => Omit<Puzzle, 'seed'> & { answer: string };

const generators: Gen[] = [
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

/** Raw puzzle including its plain answer. Nodes use this; the API only exposes the hashed answer. */
export function generatePuzzleWithAnswer(seed: string): Puzzle & { plainAnswer: string } {
  const r = new Rng(`COGITO_PUZZLE_V1|${seed}`);
  const g = generators[r.int(0, generators.length - 1)](r);
  const plainAnswer = normalizeAnswer(g.answer);
  return { seed, kind: g.kind, difficulty: g.difficulty, prompt: g.prompt, answerFormat: g.answerFormat, plainAnswer };
}

export function generatePuzzle(seed: string): Puzzle {
  const { plainAnswer: _omit, ...p } = generatePuzzleWithAnswer(seed);
  return p;
}

export function checkAnswer(seed: string, answer: string): boolean {
  return generatePuzzleWithAnswer(seed).plainAnswer === normalizeAnswer(answer);
}
