"""통계 계산: 신뢰구간, 검정, 분포. 파이썬 기본 기능만 사용합니다."""

import math

Z = 1.959964  # 정규분포의 양쪽 2.5% 지점 (95% 신뢰구간)


def t_value(df):
    """t분포의 양쪽 2.5% 지점. 표본이 적을수록 구간을 넓힙니다. (자유도 3 이상에서 쓰는 근사식)"""
    z = Z
    return (z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
            + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3))


def percentile(ordered, share):
    place = (len(ordered) - 1) * share
    low = math.floor(place)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (place - low)


def mean_interval(values):
    """평균과 95% 신뢰구간."""
    n = len(values)
    mean = sum(values) / n
    if n < 2:
        return {"mean": mean, "low": None, "high": None}
    deviation = math.sqrt(sum((x - mean) ** 2 for x in values) / (n - 1))
    error = t_value(n - 1) * deviation / math.sqrt(n)
    return {"mean": mean, "low": mean - error, "high": mean + error}


def ratio_interval(ratios):
    """배율의 기하평균과 95% 신뢰구간. 2배와 0.5배가 서로 상쇄되도록 로그로 평균을 냅니다."""
    logs = mean_interval([math.log(ratio) for ratio in ratios])
    return {key: None if value is None else math.exp(value) for key, value in logs.items()}


def share_interval(hits, n):
    """비율과 95% 신뢰구간 (윌슨 방법)."""
    share = hits / n
    center = (share + Z * Z / (2 * n)) / (1 + Z * Z / n)
    half = Z * math.sqrt(share * (1 - share) / n + Z * Z / (4 * n * n)) / (1 + Z * Z / n)
    return {"share": share, "low": max(0.0, center - half), "high": min(1.0, center + half)}


def sign_test(wins, losses):
    """부호검정의 양측 p값. 두 방법이 이길 확률이 같다면 이만큼 치우칠 확률입니다. (무승부는 제외)"""
    n = wins + losses
    if n == 0:
        return 1.0
    if n <= 1000:  # 정확한 이항확률
        return min(1.0, 2 * sum(math.comb(n, k) for k in range(min(wins, losses) + 1)) / 2 ** n)
    return math.erfc(max(0, abs(wins - losses) - 1) / math.sqrt(2 * n))


def correlation(xs, ys):
    """피어슨 상관계수 r과 95% 신뢰구간 (피셔 변환). 한쪽 값이 모두 같으면 계산할 수 없습니다."""
    n = len(xs)
    if n < 4 or min(xs) == max(xs) or min(ys) == max(ys):
        return None
    mean_x, mean_y = sum(xs) / n, sum(ys) / n
    together = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    spread = math.sqrt(sum((x - mean_x) ** 2 for x in xs)) * math.sqrt(sum((y - mean_y) ** 2 for y in ys))
    r = max(-1.0, min(1.0, together / spread))
    if abs(r) > 1 - 1e-12:
        return {"r": r, "low": r, "high": r}
    center, half = math.atanh(r), Z / math.sqrt(n - 3)
    return {"r": r, "low": math.tanh(center - half), "high": math.tanh(center + half)}


def histogram(values, bins=40, step=None):
    """양 끝 0.5%는 가장자리 막대에 합쳐서 셉니다.

    step은 값의 최소 단위입니다. 막대 너비를 그 배수로 맞춰야 막대마다 들어가는 값의 개수가 같습니다.
    """
    ordered = sorted(values)
    low, high = percentile(ordered, 0.005), percentile(ordered, 0.995)
    width = (high - low) / bins or 1
    if step:
        low = math.floor(low / step + 1e-6) * step
        width = max(1, math.ceil((high - low) / bins / step - 1e-6)) * step
        bins = math.floor((high - low) / width + 1e-6) + 1
    counts = [0] * bins
    for value in values:
        counts[max(0, min(bins - 1, math.floor((value - low) / width + 1e-6)))] += 1
    return {"low": low, "width": width, "counts": counts}
