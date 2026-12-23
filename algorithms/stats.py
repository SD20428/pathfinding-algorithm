"""여러 실험이 함께 쓰는 통계 계산. 파이썬 기본 기능만 사용합니다."""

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


def holm(p_values):
    """여러 번 검정할 때 우연히 유의해지는 일을 막도록 p값을 보정합니다 (Holm 방법)."""
    order = sorted(range(len(p_values)), key=lambda i: p_values[i])
    adjusted = [0.0] * len(p_values)
    highest = 0.0
    for rank, i in enumerate(order):
        highest = max(highest, min(1.0, p_values[i] * (len(p_values) - rank)))
        adjusted[i] = highest
    return adjusted


def histogram(values, bins=40):
    """양 끝 0.5%는 가장자리 막대에 합쳐서 셉니다."""
    ordered = sorted(values)
    low, high = percentile(ordered, 0.005), percentile(ordered, 0.995)
    width = (high - low) / bins or 1
    counts = [0] * bins
    for value in values:
        counts[max(0, min(bins - 1, int((value - low) / width)))] += 1
    return {"low": low, "width": width, "counts": counts}
