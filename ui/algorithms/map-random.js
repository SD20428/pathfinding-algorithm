// 지도를 만들 때 쓰는 난수 (MT19937). 파이썬의 random.Random과 같은 순서의 난수를 만듭니다.
// 예시 결과(data/city_100.csv)의 시드 번호로 같은 지도를 다시 만들어야 하므로 계산 방법을 바꾸면 안 됩니다.

const N = 624;
const M = 397;

// ---------- 글자로 된 시드를 숫자로 바꾸는 SHA-512 ----------

const MASK64 = (1n << 64n) - 1n;

function firstPrimes(count) {
  const primes = [];
  for (let n = 2; primes.length < count; n++) if (primes.every(p => n % p)) primes.push(n);
  return primes;
}

// SHA-512의 상수: 소수의 제곱근과 세제곱근에서 소수점 아래 64비트
function rootFraction(prime, degree) {
  const target = BigInt(prime) << (64n * degree);
  let [low, high] = [0n, BigInt(prime) << 64n];
  while (low < high) {
    const middle = (low + high + 1n) >> 1n;
    if (middle ** degree <= target) low = middle;
    else high = middle - 1n;
  }
  return low & MASK64;
}

const PRIMES = firstPrimes(80);
const INITIAL = PRIMES.slice(0, 8).map(prime => rootFraction(prime, 2n));
const ROUNDS = PRIMES.map(prime => rootFraction(prime, 3n));

const rotate = (x, n) => ((x >> n) | (x << (64n - n))) & MASK64;

export function sha512(bytes) {
  const padded = new Uint8Array(Math.ceil((bytes.length + 17) / 128) * 128);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setBigUint64(padded.length - 8, BigInt(bytes.length) * 8n);

  const hash = [...INITIAL];
  for (let block = 0; block < padded.length; block += 128) {
    const w = Array.from({ length: 16 }, (_, i) => view.getBigUint64(block + i * 8));
    for (let i = 16; i < 80; i++) {
      const s0 = rotate(w[i - 15], 1n) ^ rotate(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotate(w[i - 2], 19n) ^ rotate(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w.push((w[i - 16] + s0 + w[i - 7] + s1) & MASK64);
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 80; i++) {
      const s1 = rotate(e, 14n) ^ rotate(e, 18n) ^ rotate(e, 41n);
      const t1 = h + s1 + ((e & f) ^ (~e & MASK64 & g)) + ROUNDS[i] + w[i];
      const s0 = rotate(a, 28n) ^ rotate(a, 34n) ^ rotate(a, 39n);
      const t2 = s0 + ((a & b) ^ (a & c) ^ (b & c));
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) & MASK64, c, b, a, (t1 + t2) & MASK64];
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => { hash[i] = (hash[i] + value) & MASK64; });
  }
  const result = new Uint8Array(64);
  const output = new DataView(result.buffer);
  hash.forEach((value, i) => output.setBigUint64(i * 8, value));
  return result;
}

// ---------- 시드 → 32비트 정수의 목록 (낮은 자리부터) ----------

function textToKey(text) {
  const bytes = new TextEncoder().encode(text);
  const all = [...bytes, ...sha512(bytes)].reverse();
  const key = [];
  for (let i = 0; i < all.length; i += 4) {
    key.push((all[i] | (all[i + 1] ?? 0) << 8 | (all[i + 2] ?? 0) << 16 | (all[i + 3] ?? 0) << 24) >>> 0);
  }
  while (key.length > 1 && key.at(-1) === 0) key.pop();
  return key;
}

function numberToKey(number) {
  const size = Math.abs(Math.trunc(number));
  const high = Math.floor(size / 2 ** 32);
  return high ? [size >>> 0, high >>> 0] : [size >>> 0];
}

// ---------- 난수 생성기 ----------

export class MapRandom {
  #state = new Uint32Array(N);
  #next = N;

  // seed: 글자 또는 정수
  constructor(seed) {
    const key = typeof seed === 'string' ? textToKey(seed) : numberToKey(seed);
    const s = this.#state;
    s[0] = 19650218;
    for (let i = 1; i < N; i++) s[i] = Math.imul(1812433253, s[i - 1] ^ (s[i - 1] >>> 30)) + i;
    let [i, j] = [1, 0];
    const advance = () => {
      if (++i >= N) {
        s[0] = s[N - 1];
        i = 1;
      }
    };
    for (let k = Math.max(N, key.length); k; k--) {
      s[i] = (s[i] ^ Math.imul(s[i - 1] ^ (s[i - 1] >>> 30), 1664525)) + key[j] + j;
      advance();
      if (++j >= key.length) j = 0;
    }
    for (let k = N - 1; k; k--) {
      s[i] = (s[i] ^ Math.imul(s[i - 1] ^ (s[i - 1] >>> 30), 1566083941)) - i;
      advance();
    }
    s[0] = 0x80000000;
  }

  #word() {
    const s = this.#state;
    if (this.#next >= N) {
      for (let k = 0; k < N; k++) {
        const y = (s[k] & 0x80000000) | (s[(k + 1) % N] & 0x7fffffff);
        s[k] = s[(k + M) % N] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.#next = 0;
    }
    let y = s[this.#next++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }

  // 0 이상 1 미만
  random() {
    const high = this.#word() >>> 5;
    const low = this.#word() >>> 6;
    return (high * 67108864 + low) / 9007199254740992;
  }

  // 0 이상 n 미만의 정수
  below(n) {
    const shift = Math.clz32(n);
    let value;
    do value = this.#word() >>> shift; while (value >= n);
    return value;
  }

  // low 이상 high 이하의 정수
  integer(low, high) {
    return low + this.below(high - low + 1);
  }

  uniform(low, high) {
    return low + (high - low) * this.random();
  }

  // low와 high의 가운데가 가장 자주 나오는 삼각분포
  triangular(low, high) {
    const u = this.random();
    return u > 0.5 ? high + (low - high) * Math.sqrt((1 - u) * 0.5) : low + (high - low) * Math.sqrt(u * 0.5);
  }

  choice(items) {
    return items[this.below(items.length)];
  }

  // 배열 자체의 순서를 섞습니다.
  shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
  }

  // 순서를 섞은 새 배열 (파이썬의 random.sample로 전부 뽑은 것과 같습니다)
  shuffled(items) {
    const pool = [...items];
    const result = [];
    for (let left = pool.length; left > 0; left--) {
      const j = this.below(left);
      result.push(pool[j]);
      pool[j] = pool[left - 1];
    }
    return result;
  }
}
