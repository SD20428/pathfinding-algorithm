"""experiments/results에 저장된 실험 1~3의 CSV를 통계 자료로 만듭니다.

실행: py -m algorithms.saved_results     (통계표를 exp*_stats.csv로 저장)

- 실험 1: 지도 종류와 크기별로 다익스트라와 두 가지 A*의 시간·확장한 칸 수 비교
- 실험 2: 복합 도심 지도에서 Q-learning 학습 조건별 최소비용 도달률 비교
- 실험 3: 방향을 바꿀 때 비용을 더하면 경로가 어떻게 달라지는지 비교

같은 시드끼리 짝지어 비교하고, 실험마다 여러 번 검정하므로 p값을 Holm 방법으로 보정합니다.
"""

import csv
import sys
from pathlib import Path
from statistics import median

from .stats import holm, mean_interval, ratio_interval, share_interval, sign_test

FOLDER = Path(__file__).resolve().parent.parent / "experiments" / "results"
SAME = 1e-6  # 비용이 같다고 보는 오차


def read(name):
    """CSV를 읽고 숫자로 된 칸은 숫자로 바꿉니다."""
    def convert(text):
        try:
            return float(text)
        except ValueError:
            return text

    with open(FOLDER / name, encoding="utf-8-sig", newline="") as file:
        return [{key: convert(value) for key, value in row.items()} for row in csv.DictReader(file)]


def group_by(rows, *names):
    groups = {}
    for row in rows:
        groups.setdefault(tuple(row[name] for name in names), []).append(row)
    return groups


def number(value, digits=2):
    text = f"{value:.{digits}f}"
    return text.rstrip("0").rstrip(".") if "." in text else text


def show_p(p):
    return "< 0.0001" if p < 0.0001 else f"{p:.4f}"


def show_range(interval, digits=2, scale=1):
    return f"{interval['low'] * scale:.{digits}f} ~ {interval['high'] * scale:.{digits}f}"


def point(label, count, interval):
    mean = interval["mean"] if "mean" in interval else interval["share"]
    return {"label": label, "count": count, "mean": mean, "low": interval["low"], "high": interval["high"]}


def compare(pairs):
    """짝지은 값 (앞, 뒤)에서 앞이 큰 경우와 뒤가 큰 경우를 세어 부호검정을 합니다."""
    wins = sum(a > b + SAME for a, b in pairs)
    losses = sum(b > a + SAME for a, b in pairs)
    return wins, losses, sign_test(wins, losses)


# ---------- 실험 1: 탐색 시간과 확장한 칸 수 ----------

ASTAR_KINDS = ("A*(기존)", "A*(정밀)")


def judge(interval, p):
    """신뢰구간과 보정한 p값이 모두 차이를 가리킬 때만 빠르다고 판단합니다."""
    if p < 0.05 and interval["low"] > 1:
        return "빠름"
    if p < 0.05 and interval["high"] < 1:
        return "느림"
    return "판단 보류"


def analyze_exp1():
    groups = group_by(read("exp1_raw.csv"), "지도", "크기")
    results = []
    for (kind, size), rows in groups.items():
        for name in ASTAR_KINDS:
            times = [(r["다익스트라 ms"], r[f"{name} ms"]) for r in rows]
            wins, _, p = compare(times)
            results.append({
                "kind": kind, "size": int(size), "name": name, "n": len(rows), "wins": wins, "p": p,
                "speed": ratio_interval([d / a for d, a in times]),
                "expanded": ratio_interval([r["다익스트라 확장"] / r[f"{name} 확장"] for r in rows]),
            })
    results.sort(key=lambda r: r["size"])  # 지도 종류의 순서는 그대로 둡니다.
    results.sort(key=lambda r: list(dict.fromkeys(kind for kind, _ in groups)).index(r["kind"]))
    for result, p in zip(results, holm([r["p"] for r in results])):
        result["holm"] = p
        result["verdict"] = judge(result["speed"], p)

    findings = []
    for name in ASTAR_KINDS:
        for verdict in ("빠름", "느림", "판단 보류"):
            by_kind = {}
            for r in results:
                if (r["name"], r["verdict"]) == (name, verdict):
                    by_kind.setdefault(r["kind"], []).append(str(r["size"]))
            if by_kind:
                places = ", ".join(f"{kind} {'·'.join(sizes)}칸" for kind, sizes in by_kind.items())
                meaning = {"빠름": "다익스트라보다 빨랐습니다", "느림": "다익스트라보다 느렸습니다",
                           "판단 보류": "차이가 있다고 판단하기 어렵습니다"}[verdict]
                findings.append(f"{name}: {places} 지도에서 {meaning}.")
    least = min(results, key=lambda r: r["expanded"]["low"])
    findings.append(
        f"확장한 칸 수는 모든 조건에서 A*가 적었습니다. 차이가 가장 작은 조건에서도 다익스트라가 A*의 평균 {least['expanded']['mean']:.2f}배를 확인했습니다."
        if least["expanded"]["low"] > 1 else "일부 조건에서는 확장한 칸 수가 줄었다고 보기 어렵습니다.")

    def charts(key):
        return [{
            "title": kind, "xName": "지도 한 변의 칸 수", "reference": 1, "referenceLabel": "점선: 다익스트라와 같음",
            "series": [{"name": name, "points": [
                point(str(r["size"]), r["n"], r[key]) for r in results if (r["kind"], r["name"]) == (kind, name)
            ]} for name in ASTAR_KINDS],
        } for kind in dict.fromkeys(r["kind"] for r in results)]

    return {
        "id": "exp1",
        "title": "실험 1. 지도 종류와 크기별 탐색 비교",
        "source": "exp1_raw.csv, exp1_summary.csv",
        "description": "조건마다 무작위 지도 30개에서 다익스트라와 A*를 짝지어 비교했습니다. 배율이 1보다 크면 A*가 유리합니다. "
                       "A*(기존)은 모든 칸이 선호 구역이라고 가정하고, A*(정밀)은 지도에 실제로 있는 가장 싼 칸을 기준으로 추정합니다.",
        "findings": findings,
        "metrics": [
            {"name": "A* 속도 배율 (다익스트라 시간 ÷ A* 시간)", "format": "ratio", "charts": charts("speed")},
            {"name": "확장한 칸 수 배율 (다익스트라 ÷ A*)", "format": "ratio", "charts": charts("expanded")},
        ],
        "tables": [{"name": "exp1_stats", "title": "조건별 통계표", "rows": [{
            "지도": r["kind"], "크기": r["size"], "방법": r["name"], "지도 수": r["n"],
            "속도 배율": round(r["speed"]["mean"], 2), "속도 95% 구간": show_range(r["speed"]),
            "A*가 빠른 지도": f"{r['wins']}/{r['n']}", "p값(보정)": show_p(r["holm"]), "판단": r["verdict"],
            "확장 배율": round(r["expanded"]["mean"], 2), "확장 95% 구간": show_range(r["expanded"]),
        } for r in results]}],
    }


# ---------- 실험 2: Q-learning 학습 조건 ----------

CONDITIONS = ("학습 횟수", "할인율", "탐험률 감소", "학습률")
STAGE_CONDITION = {"1 학습 횟수": "학습 횟수", "2 할인율": "할인율", "3 탐험 감소": "탐험률 감소", "4 학습률": "학습률"}


def analyze_exp2():
    rows = read("exp2_raw.csv")
    theory_rows = read("exp2_theory.csv")
    city = next(row for row in theory_rows if row["지도"] == "복합 도심")
    optimal = city["최소비용"]
    results = []
    for (stage, *values), group in group_by(rows, "단계", *CONDITIONS).items():
        costs = {row["시드"]: row["비용"] for row in group}
        target = city[f"할인율 {values[1]}"]
        results.append({
            "stage": stage, "values": dict(zip(CONDITIONS, values)), "n": len(group), "costs": costs, "target": target,
            "optimal": share_interval(sum(abs(c - optimal) < SAME for c in costs.values()), len(group)),
            "theory": share_interval(sum(abs(c - target) < SAME for c in costs.values()), len(group)),
            "cost": mean_interval(list(costs.values())),
            "seconds": sum(row["학습 ms"] for row in group) / len(group) / 1000,
        })

    def pick(stage, **values):
        return next(r for r in results if r["stage"] == stage and all(r["values"][k] == v for k, v in values.items()))

    # 단계마다 첫 조건을 기준으로, 같은 시드에서 최소비용 도달 여부가 어떻게 바뀌었는지 비교합니다.
    pairs = []
    for stage, condition in STAGE_CONDITION.items():
        first, *others = [r for r in results if r["stage"] == stage]
        pairs += [(condition, first, other) for other in others]
    pairs.append(("할인율", pick("3 탐험 감소", **{"탐험률 감소": 1.0}), pick("5 탐험만 유지")))
    comparisons = []
    for condition, first, other in pairs:
        reached = [(abs(other["costs"][s] - optimal) < SAME, abs(cost - optimal) < SAME)
                   for s, cost in first["costs"].items()]
        gained, lost, p = compare(reached)
        comparisons.append({"condition": condition, "first": first, "other": other, "gained": gained, "lost": lost, "p": p})
    for comparison, p in zip(comparisons, holm([c["p"] for c in comparisons])):
        comparison["holm"] = p

    def hits(r, key="optimal"):
        return f"{round(r[key]['share'] * r['n'])}/{r['n']}"

    def change(c):
        return f"{c['condition']} {number(c['first']['values'][c['condition']], 4)}→{number(c['other']['values'][c['condition']], 4)}"

    findings = []
    clear = [c for c in comparisons if c["holm"] < 0.05]
    unclear = [c for c in comparisons if c["holm"] >= 0.05]
    for c in clear:
        findings.append(f"{change(c)}: 최소비용 도달이 {hits(c['first'])}에서 {hits(c['other'])}으로 바뀌었습니다(보정한 p {show_p(c['holm'])}).")
    if unclear:
        findings.append(f"다음 변화의 효과는 확인되지 않았습니다: {', '.join(change(c) for c in unclear)}.")
    kept = pick("5 탐험만 유지")
    findings.append(
        f"할인율 {number(kept['values']['할인율'])}에서는 탐험을 계속 유지해도 최소비용({number(optimal)})에 {hits(kept)}번 도달했습니다. "
        f"대신 이 할인율에서 이론상 가장 좋은 경로(비용 {number(kept['target'])})에 {hits(kept, 'theory')}번 도달했습니다. 학습 부족이 아니라 할인율이 정한 한계입니다.")
    missed = [f"{row['지도']}(할인율 {name.split()[-1]}: {number(value)}, 최소비용 {number(row['최소비용'])})"
              for row in theory_rows for name, value in row.items()
              if name.startswith("할인율") and abs(value - row["최소비용"]) > SAME]
    if missed:
        findings.append(f"완벽하게 학습해도 할인율 때문에 최소비용을 놓치는 경우: {', '.join(missed)}.")

    def charts(keys):
        made = []
        for stage, condition in STAGE_CONDITION.items():
            group = [r for r in results if r["stage"] == stage]
            fixed = ", ".join(f"{k} {number(group[0]['values'][k], 4)}" for k in CONDITIONS if k != condition)
            made.append((f"{condition} 변화 ({fixed})", condition, group))
        kept_first = pick("3 탐험 감소", **{"탐험률 감소": 1.0})
        made.append(("탐험을 줄이지 않을 때 할인율 변화 (학습 10000회)", "할인율", [kept, kept_first]))
        return [{
            "title": title, "xName": condition, "reference": None,
            "series": [{"name": name, "points": [
                point(number(r["values"][condition], 4), r["n"], r[key]) for r in group
            ]} for key, name in keys],
        } for title, condition, group in made]

    return {
        "id": "exp2",
        "title": "실험 2. Q-learning 학습 조건 비교",
        "source": "exp2_raw.csv, exp2_summary.csv, exp2_theory.csv",
        "description": f"복합 도심 지도(최소비용 {number(optimal)})에서 조건마다 시드 30개로 학습했습니다. 단계마다 조건 하나만 바꿨습니다. "
                       "‘이론상 비용’은 그 할인율에서 완벽하게 학습했을 때의 비용입니다. 탐험률 감소 1은 탐험을 줄이지 않는다는 뜻입니다. 단계 1의 학습 5000회와 단계 2의 할인율 0.92, 단계 3의 탐험률 감소 1과 단계 4의 학습률 0.4는 같은 데이터입니다.",
        "findings": findings,
        "metrics": [
            {"name": "도달률", "format": "percent", "domain": [0, 1],
             "charts": charts([("optimal", "최소비용 도달"), ("theory", "이론상 비용 도달")])},
            {"name": "평균 비용", "format": "number", "charts": charts([("cost", "평균 비용")])},
        ],
        "tables": [
            {"name": "exp2_stats", "title": "조건별 통계표", "rows": [{
                "단계": r["stage"], **{k: number(v, 4) for k, v in r["values"].items()}, "시드 수": r["n"],
                "최소비용 도달": hits(r), "도달률(%)": round(r["optimal"]["share"] * 100, 1),
                "도달률 95% 구간(%)": show_range(r["optimal"], 1, 100),
                "이론상 비용": r["target"], "이론상 비용 도달": hits(r, "theory"),
                "평균 비용": round(r["cost"]["mean"], 2), "비용 95% 구간": show_range(r["cost"]),
                "평균 학습 시간(초)": round(r["seconds"], 2),
            } for r in results]},
            {"name": "exp2_compare", "title": "조건 변화의 효과 (같은 시드끼리 비교)", "rows": [{
                "변화": change(c), "기준 도달": hits(c["first"]), "변경 후 도달": hits(c["other"]),
                "새로 도달한 시드": c["gained"], "도달하지 못하게 된 시드": c["lost"],
                "p값": show_p(c["p"]), "p값(보정)": show_p(c["holm"]),
                "판단": "차이 있음" if c["holm"] < 0.05 else "판단 보류" if c["gained"] + c["lost"] else "모든 시드가 같음",
            } for c in comparisons]},
            {"name": "exp2_theory_stats", "title": "할인율별 이론상 비용이 최소비용보다 비싼 정도(%)", "rows": [{
                "지도": row["지도"], "최소비용": row["최소비용"],
                **{name: round((value / row["최소비용"] - 1) * 100, 1) for name, value in row.items() if name.startswith("할인율")},
            } for row in theory_rows]},
        ],
    }


# ---------- 실험 3: 방향 전환 비용 ----------

def move_cost(row):
    """전환 비용을 뺀 순수한 이동 비용."""
    return row["총비용"] - row["전환 비용"] * row["다익스트라 전환"]


def analyze_exp3():
    groups = group_by(read("exp3_random_raw.csv"), "지도", "전환 비용")
    results = []
    for (kind, penalty), rows in groups.items():
        before = {row["시드"]: row for row in groups[kind, 0.0]}
        turns = [(before[r["시드"]]["다익스트라 전환"], r["다익스트라 전환"]) for r in rows]
        reduced, increased, p = compare(turns)
        results.append({
            "kind": kind, "penalty": penalty, "n": len(rows), "reduced": reduced, "increased": increased, "p": p,
            "turns": mean_interval([after for _, after in turns]),
            "saved": mean_interval([first - after for first, after in turns]),
            "extra": mean_interval([(move_cost(r) / move_cost(before[r["시드"]]) - 1) * 100 for r in rows]),
            "same": share_interval(sum(r["같은 경로"] == "O" for r in rows), len(rows)),
            "ties": median(r["동점 최적 경로 수"] for r in rows),
            "only": sum(r["동점 최적 경로 수"] == 1 for r in rows),
            "expanded": ratio_interval([r["다익스트라 확장"] / r["A* 확장"] for r in rows]),
        })
    tested = [r for r in results if r["penalty"] > 0]
    for result, p in zip(tested, holm([r["p"] for r in tested])):
        result["holm"] = p

    kinds = list(dict.fromkeys(r["kind"] for r in results))
    top = max(r["penalty"] for r in results)
    findings = []
    for kind in kinds:
        first = next(r for r in results if (r["kind"], r["penalty"]) == (kind, 0))
        last = next(r for r in results if (r["kind"], r["penalty"]) == (kind, top))
        if last["reduced"] + last["increased"] == 0:
            findings.append(f"{kind}: 전환 비용을 {number(top)}까지 올려도 방향 전환 횟수가 모든 지도에서 그대로였습니다(평균 {last['turns']['mean']:.1f}회).")
            continue
        change = f"{kind}: 전환 비용을 0에서 {number(top)}로 올리자 방향 전환이 평균 {first['turns']['mean']:.1f}회에서 {last['turns']['mean']:.1f}회로"
        findings.append(
            f"{change} 줄었고(보정한 p {show_p(last['holm'])}), 이동 비용은 평균 {last['extra']['mean']:.1f}% 늘었습니다."
            if last["holm"] < 0.05 else f"{change} 바뀌었지만 차이가 확인되지 않았습니다.")
    small = [r for r in results if r["penalty"] == 0.5 and r["reduced"]]
    findings.append("전환 비용을 0.5만 더해도 " + ", ".join(
        f"{r['kind']}에서 전환이 {r['saved']['mean']:.1f}회 줄고 이동 비용은 {r['extra']['mean']:.1f}% 늘었습니다" if r is small[-1]
        else f"{r['kind']}에서 전환이 {r['saved']['mean']:.1f}회 줄고 이동 비용은 {r['extra']['mean']:.1f}% 늘었으며" for r in small)
        + ". 전환 비용이 0일 때는 비용이 같은 경로 중 하나를 임의로 고르므로, 줄어든 횟수의 일부는 이 선택이 정리된 효과입니다.")
    without = [r for r in results if r["penalty"] == 0]
    with_penalty = [r for r in results if r["penalty"] > 0]

    def same(group):
        return f"{sum(round(r['same']['share'] * r['n']) for r in group)}/{sum(r['n'] for r in group)}"

    findings.append(f"다익스트라와 A*가 똑같은 경로를 고른 경우는 전환 비용이 없을 때 {same(without)}, 있을 때 {same(with_penalty)}입니다. "
                    "비용이 같은 경로가 줄어들수록 두 방법의 경로가 일치하기 쉽습니다.")

    def charts(key):
        return [{
            "title": kind, "xName": "전환 비용", "reference": 1 if key == "expanded" else None,
            "referenceLabel": "점선: 두 방법이 같음",
            "series": [{"name": kind, "points": [
                point(number(r["penalty"]), r["n"], r[key]) for r in results if r["kind"] == kind
            ]}],
        } for kind in kinds]

    maps = read("exp3_maps.csv")
    first_maps = {row["지도"]: row for row in maps if row["전환 비용"] == 0}
    return {
        "id": "exp3",
        "title": "실험 3. 방향 전환 비용의 효과",
        "source": "exp3_random_raw.csv, exp3_random_summary.csv, exp3_maps.csv",
        "description": "방향을 바꿀 때마다 비용을 더하면 경로가 얼마나 곧아지는지 비교했습니다. 무작위 지도는 종류마다 30개이고, "
                       "같은 지도에서 전환 비용만 바꿔 짝지었습니다. 비교용 지도 5개는 실행할 때마다 결과가 같아 검정하지 않고 표로만 보여 줍니다.",
        "findings": findings,
        "metrics": [
            {"name": "평균 방향 전환 횟수", "format": "number", "domainFromZero": True, "charts": charts("turns")},
            {"name": "두 방법의 경로가 같은 비율", "format": "percent", "domain": [0, 1], "charts": charts("same")},
            {"name": "확장한 칸 수 배율 (다익스트라 ÷ A*)", "format": "ratio", "charts": charts("expanded")},
        ],
        "tables": [
            {"name": "exp3_stats", "title": "무작위 지도 통계표", "rows": [{
                "지도": r["kind"], "전환 비용": r["penalty"], "지도 수": r["n"],
                "평균 전환": round(r["turns"]["mean"], 1), "전환 95% 구간": show_range(r["turns"], 1),
                "줄어든 전환": round(r["saved"]["mean"], 1),
                "p값(보정)": show_p(r["holm"]) if "holm" in r else "기준",
                "이동 비용 증가(%)": round(r["extra"]["mean"], 1),
                "같은 경로": f"{round(r['same']['share'] * r['n'])}/{r['n']}",
                "같은 경로 95% 구간(%)": show_range(r["same"], 0, 100),
                "동점 경로 수(중앙값)": r["ties"], "경로가 하나뿐인 지도": f"{r['only']}/{r['n']}",
                "확장 배율": round(r["expanded"]["mean"], 2), "확장 95% 구간": show_range(r["expanded"]),
            } for r in results]},
            {"name": "exp3_maps_stats", "title": "비교용 지도 (고정된 지도, 검정 없음)", "rows": [{
                "지도": row["지도"], "전환 비용": row["전환 비용"], "전환 횟수": row["다익스트라 전환"],
                "줄어든 전환": first_maps[row["지도"]]["다익스트라 전환"] - row["다익스트라 전환"],
                "이동 비용": round(move_cost(row), 2),
                "이동 비용 증가(%)": round((move_cost(row) / move_cost(first_maps[row["지도"]]) - 1) * 100, 1),
                "동점 경로 수": row["동점 최적 경로 수"], "같은 경로": row["같은 경로"],
                "확장 배율": round(row["다익스트라 확장"] / row["A* 확장"], 2),
            } for row in maps]},
        ],
    }


def analyze():
    return {"experiments": [analyze_exp1(), analyze_exp2(), analyze_exp3()]}


def save_tables():
    """통계표를 원본 옆에 CSV로 저장하고 파일 이름을 돌려줍니다."""
    names = []
    for experiment in analyze()["experiments"]:
        for table in experiment["tables"]:
            path = FOLDER / f"{table['name']}.csv"
            with open(path, "w", encoding="utf-8-sig", newline="") as file:
                writer = csv.DictWriter(file, table["rows"][0].keys())
                writer.writeheader()
                writer.writerows(table["rows"])
            names.append(path.name)
    return names


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print("저장했습니다:", ", ".join(save_tables()))
