"""화면에서 고른 x축과 y축으로 복합 도심 결과(city_크기.csv)를 분석합니다.

y축에 '시드 수'를 고르면 x축 값의 분포를, 나머지를 고르면 두 값의 관계를 계산합니다.
"""

from .city_experiment import METHODS, csv_path, load
from .stats import correlation, histogram, mean_interval, percentile, ratio_interval

COUNT = "시드 수"        # y축에만 있는 항목
MAX_POINTS = 10_000      # 그래프에 찍는 점의 최대 개수 (통계는 항상 모든 시드로 계산)
GROUPS = 10
ITEMS = {"비용": "비용", "이동 횟수": "이동 횟수", "확장": "확장한 칸 수", "ms": "시간(ms)"}


def make_variables():
    """축으로 고를 수 있는 항목. kind는 표시 방법, columns는 계산에 쓰는 CSV의 열입니다."""
    result = {
        "직선거리": {"group": "지도", "kind": "integer", "columns": ["직선거리"]},
        **{f"{name} 비율": {"group": "지도", "kind": "share", "columns": [f"{name} 비율"]}
           for name in ("건물", "혼잡", "경사", "선호")},
        "시드 번호": {"group": "지도", "kind": "integer", "columns": ["시드"]},
    }
    for name in METHODS.values():
        for item, label in ITEMS.items():
            kind = "integer" if item in ("이동 횟수", "확장") else "number"
            result[f"{name} {label}"] = {"group": name, "kind": kind, "columns": [f"{name} {item}"]}
    # 다익스트라와 A*의 비용은 항상 같으므로 비용과 이동 횟수는 BFS와 비교하는 배율만 둡니다.
    for item, pairs in {
        "ms": [("다익스트라", "A*"), ("BFS", "A*"), ("다익스트라", "BFS")],
        "확장": [("다익스트라", "A*"), ("BFS", "A*"), ("BFS", "다익스트라")],
        "비용": [("BFS", "다익스트라")],
        "이동 횟수": [("다익스트라", "BFS")],
    }.items():
        for top, bottom in pairs:
            label = "시간" if item == "ms" else ITEMS[item]
            result[f"{label} 배율: {top} ÷ {bottom}"] = {
                "group": "배율 (앞의 값 ÷ 뒤의 값)", "kind": "ratio", "columns": [f"{top} {item}", f"{bottom} {item}"],
            }
    return result


VARIABLES = make_variables()
_cache = {}  # 축을 바꿀 때마다 CSV를 다시 읽지 않도록 크기마다 마지막 결과를 기억합니다.


def load_cached(size):
    path = csv_path(size)
    if not path.exists():
        return []
    info = path.stat()
    version = (path, info.st_mtime_ns, info.st_size)
    saved = _cache.get(size)
    if saved is None or saved[0] != version:
        saved = _cache[size] = (version, load(size))
    return saved[1]


def values_of(rows, name):
    columns = VARIABLES[name]["columns"]
    if len(columns) == 1:
        return [row[columns[0]] for row in rows]
    top, bottom = columns
    return [row[top] / row[bottom] for row in rows]


def split_groups(pairs):
    """x가 작은 순서로 시드 수가 비슷하게 나눕니다. x가 같은 시드는 같은 묶음에 넣습니다."""
    pairs = sorted(pairs)
    n = len(pairs)
    target = n / min(GROUPS, max(1, n // 5))
    groups, start = [], 0
    while start < n:
        end = min(n, max(start + 2, round(start + target)))
        while end < n and pairs[end][0] == pairs[end - 1][0]:
            end += 1
        if n - end < target / 2:  # 너무 작은 마지막 묶음은 앞의 묶음에 합칩니다.
            end = n
        groups.append(pairs[start:end])
        start = end
    return groups


def axis_range(values):
    """아주 큰 값 몇 개 때문에 그래프가 눌리지 않도록 양 끝 0.5%를 뺀 범위입니다."""
    ordered = sorted(values)
    return [percentile(ordered, 0.005), percentile(ordered, 0.995)]


def explore(size, x, y):
    if x not in VARIABLES or (y != COUNT and y not in VARIABLES):
        raise ValueError("고를 수 없는 축입니다.")
    rows = load_cached(size)
    n = len(rows)
    result = {
        "count": n, "x": x, "y": y,
        "variables": [{"name": name, "group": v["group"], "kind": v["kind"]} for name, v in VARIABLES.items()],
    }
    if n < 2:
        return result

    xs = values_of(rows, x)
    if y == COUNT:
        ordered = sorted(xs)
        average = ratio_interval if VARIABLES[x]["kind"] == "ratio" else mean_interval
        step = {"integer": 1, "share": 1 / size ** 2}.get(VARIABLES[x]["kind"])
        result["distribution"] = {
            **average(xs), "p5": percentile(ordered, 0.05), "median": percentile(ordered, 0.5),
            "p95": percentile(ordered, 0.95), "histogram": histogram(xs, step=step),
        }
        return result

    ys = values_of(rows, y)
    average = ratio_interval if VARIABLES[y]["kind"] == "ratio" else mean_interval
    groups = []
    for group in split_groups(list(zip(xs, ys))):
        group_x = [pair[0] for pair in group]
        groups.append({
            "count": len(group), "from": group_x[0], "to": group_x[-1], "x": sum(group_x) / len(group),
            **average([pair[1] for pair in group]),
        })
    step = -(-n // MAX_POINTS)
    result["relation"] = {
        "correlation": correlation(xs, ys),
        "groups": groups,
        "xRange": axis_range(xs),
        "yRange": axis_range(ys),
        "points": [[int(row["시드"]), round(a, 4), round(b, 4)] for row, a, b in zip(rows[::step], xs[::step], ys[::step])],
        # 같은 열로 계산한 두 값은 알고리즘의 성질과 관계없이 함께 움직입니다.
        "shared": x != y and bool(set(VARIABLES[x]["columns"]) & set(VARIABLES[y]["columns"])),
    }
    return result
