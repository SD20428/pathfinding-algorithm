// 통계 계산: 신뢰구간, 검정, 분포

const Z = 1.959964; // 정규분포의 양쪽 2.5% 지점 (95% 신뢰구간)

const sum = values => values.reduce((a, b) => a + b, 0);

export const sortNumbers = values => [...values].sort((a, b) => a - b);

// 소수점 아래 digits자리로 반올림합니다.
export const roundTo = (value, digits) => Number(value.toFixed(digits));

// t분포의 양쪽 2.5% 지점. 표본이 적을수록 구간을 넓힙니다. (자유도 3 이상에서 쓰는 근사식)
export function tValue(df) {
  const z = Z;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
    + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3);
}

export function percentile(ordered, share) {
  const place = (ordered.length - 1) * share;
  const low = Math.floor(place);
  const high = Math.min(low + 1, ordered.length - 1);
  return ordered[low] + (ordered[high] - ordered[low]) * (place - low);
}

// 평균과 95% 신뢰구간
export function meanInterval(values) {
  const n = values.length;
  const mean = sum(values) / n;
  if (n < 2) return { mean, low: null, high: null };
  const deviation = Math.sqrt(sum(values.map(x => (x - mean) ** 2)) / (n - 1));
  const error = tValue(n - 1) * deviation / Math.sqrt(n);
  return { mean, low: mean - error, high: mean + error };
}

// 배율의 기하평균과 95% 신뢰구간. 2배와 0.5배가 서로 상쇄되도록 로그로 평균을 냅니다.
export function ratioInterval(ratios) {
  const { mean, low, high } = meanInterval(ratios.map(Math.log));
  const restore = value => (value === null ? null : Math.exp(value));
  return { mean: restore(mean), low: restore(low), high: restore(high) };
}

// 비율과 95% 신뢰구간 (윌슨 방법)
export function shareInterval(hits, n) {
  const share = hits / n;
  const center = (share + Z * Z / (2 * n)) / (1 + Z * Z / n);
  const half = Z * Math.sqrt(share * (1 - share) / n + Z * Z / (4 * n * n)) / (1 + Z * Z / n);
  return { share, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

// 여오차함수 erfc(x), x는 0 이상. 작은 값은 급수로, 큰 값은 연분수로 계산합니다.
export function erfc(x) {
  if (x < 2) {
    let term = x;
    let total = x;
    for (let n = 1; Math.abs(term) > 1e-17 * total; n++) {
      term *= -x * x / n;
      total += term / (2 * n + 1);
    }
    return 1 - 2 / Math.sqrt(Math.PI) * total;
  }
  let fraction = x;
  for (let k = 60; k > 0; k--) fraction = x + k / 2 / fraction;
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * fraction);
}

// 부호검정의 양측 p값. 두 방법이 이길 확률이 같다면 이만큼 치우칠 확률입니다. (무승부는 제외)
export function signTest(wins, losses) {
  const n = wins + losses;
  if (n === 0) return 1;
  if (n > 1000) return erfc(Math.max(0, Math.abs(wins - losses) - 1) / Math.sqrt(2 * n));
  let chance = 2 ** -n; // 정확한 이항확률
  let total = 0;
  for (let k = 0; k <= Math.min(wins, losses); k++) {
    total += chance;
    chance *= (n - k) / (k + 1);
  }
  return Math.min(1, 2 * total);
}

// 여러 번 검정할 때 우연히 차이가 나올 가능성을 줄이도록 p값을 보정합니다. (Holm 방법)
export function holm(ps) {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]);
  const adjusted = [];
  let highest = 0;
  order.forEach((i, rank) => {
    highest = Math.max(highest, Math.min(1, ps[i] * (ps.length - rank)));
    adjusted[i] = highest;
  });
  return adjusted;
}

// 피어슨 상관계수 r과 95% 신뢰구간 (피셔 변환). 한쪽 값이 모두 같으면 계산할 수 없습니다.
export function correlation(xs, ys) {
  const n = xs.length;
  const allSame = values => values.every(value => value === values[0]);
  if (n < 4 || allSame(xs) || allSame(ys)) return null;
  const [meanX, meanY] = [sum(xs) / n, sum(ys) / n];
  const together = sum(xs.map((x, i) => (x - meanX) * (ys[i] - meanY)));
  const spread = Math.sqrt(sum(xs.map(x => (x - meanX) ** 2))) * Math.sqrt(sum(ys.map(y => (y - meanY) ** 2)));
  const r = Math.max(-1, Math.min(1, together / spread));
  if (Math.abs(r) > 1 - 1e-12) return { r, low: r, high: r };
  const [center, half] = [Math.atanh(r), Z / Math.sqrt(n - 3)];
  return { r, low: Math.tanh(center - half), high: Math.tanh(center + half) };
}

// 양 끝 0.5%를 뺀 범위를 bins개 정도의 같은 너비로 나눕니다.
// step은 값의 최소 단위입니다. 막대 너비를 그 배수로 맞춰야 막대마다 들어가는 값의 개수가 같습니다.
export function makeBins(values, step = null, bins = 40) {
  const ordered = sortNumbers(values);
  let low = percentile(ordered, 0.005);
  const high = percentile(ordered, 0.995);
  let width = (high - low) / bins || 1;
  if (step) {
    low = Math.floor(low / step + 1e-6) * step;
    width = Math.max(1, Math.ceil((high - low) / bins / step - 1e-6)) * step;
    bins = Math.floor((high - low) / width + 1e-6) + 1;
  }
  return { low, high, width, bins };
}

// 양 끝 0.5%는 가장자리 막대에 합쳐서 셉니다.
export function histogram(values, step = null, binCount = 40) {
  const { low, width, bins } = makeBins(values, step, binCount);
  const counts = Array(bins).fill(0);
  for (const value of values) counts[Math.max(0, Math.min(bins - 1, Math.floor((value - low) / width + 1e-6)))]++;
  return { low, width, counts };
}
