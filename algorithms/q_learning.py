"""Q-learning 알고리즘: 지도를 모른 채 시행착오로 경로를 학습합니다.

    Q(s, a) += α * (보상 + γ * max Q(s', a') - Q(s, a))

보상은 이동 비용의 음수이며, 목적지에 도착하면 목표 도달 보상을 더합니다.
"""

import time
from typing import NamedTuple

from .random_generator import create_random

MIN_EPSILON = 0.01
TIE_TOLERANCE = 1e-12
RECENT_EPISODES = 100


class Settings(NamedTuple):
    """화면에서 사용자가 정한 학습 조건."""

    alpha: float          # 학습률
    gamma: float          # 할인율
    epsilon: float        # 초기 탐험률
    decay: float          # 에피소드마다 탐험률에 곱하는 값
    episodes: int         # 학습 에피소드 수
    max_steps: int        # 에피소드당 최대 이동 횟수
    goal_reward: float    # 목표 도달 보상


class StartBlockedError(Exception):
    """갈 수 있는 칸이 없어 학습할 수 없는 경우."""


def train(grid, settings, seed, q=None):
    """학습을 수행하고 (Q표, 에피소드별 비용)을 반환합니다.

    목적지에 도착하지 못한 에피소드의 비용은 None입니다.
    q에 이미 학습한 Q표를 넣으면 이어서 학습합니다. (동적 상황용)
    """
    random = create_random(seed)
    if q is None:
        q = [[0.0] * len(grid.actions) for _ in grid.cells]
    epsilon = settings.epsilon
    episode_costs = []

    for _ in range(settings.episodes):
        episode_costs.append(_run_episode(grid, settings, q, epsilon, random))
        epsilon = max(MIN_EPSILON, epsilon * settings.decay)

    return q, episode_costs


def _run_episode(grid, settings, q, epsilon, random):
    """출발점에서 한 번 이동해 보며 Q표를 갱신합니다."""
    state = grid.start
    total_cost = 0.0

    for _ in range(settings.max_steps):
        moves = grid.moves[state]
        if not moves:
            raise StartBlockedError

        # 1) 행동 선택: ε 확률로 탐험, 아니면 Q값이 가장 큰 행동
        if random() < epsilon:
            move = moves[int(random() * len(moves))]
        else:
            best = _best_moves(q[state], moves)
            move = best[int(random() * len(best))]

        # 2) 보상과 다음 칸의 가치 계산
        arrived = move.target == grid.goal
        reward = -move.cost
        next_value = 0.0
        if arrived:
            reward += settings.goal_reward
        else:
            next_q = q[move.target]
            next_value = max((next_q[m.action] for m in grid.moves[move.target]), default=0.0)

        # 3) Q값 갱신
        old = q[state][move.action]
        target = reward + settings.gamma * next_value
        q[state][move.action] = old + settings.alpha * (target - old)

        total_cost += move.cost
        state = move.target
        if arrived:
            return total_cost

    return None


def _best_moves(q_row, moves):
    """가능한 이동 중 Q값이 가장 큰 것들 (동점이면 여러 개)."""
    highest = max(q_row[m.action] for m in moves)
    return [m for m in moves if abs(q_row[m.action] - highest) < TIE_TOLERANCE]


def extract_path(grid, q, max_steps):
    """학습된 Q값만 따라간 경로. 목적지에 도착하지 못하면 None입니다."""
    state = grid.start
    path = [state]
    visits = {}
    for _ in range(max_steps):
        if state == grid.goal:
            return path
        moves = grid.moves[state]
        if not moves:
            return None
        state = _best_moves(q[state], moves)[0].target
        path.append(state)
        visits[state] = visits.get(state, 0) + 1
        if visits[state] > 3:  # 같은 곳을 맴도는 경우
            return None
    return path if state == grid.goal else None


def learn(grid, settings, seed):
    """학습과 경로 추출을 한 번 수행한 결과. 반복 실행에서도 사용합니다."""
    started = time.perf_counter()
    q, episode_costs = train(grid, settings, seed)
    path = extract_path(grid, q, settings.max_steps)
    elapsed_ms = (time.perf_counter() - started) * 1000

    metrics = None
    if path is not None:
        metrics = grid.summarize_path(path)
        metrics.update(expanded=settings.episodes, time=elapsed_ms)

    recent = episode_costs[-RECENT_EPISODES:]
    succeeded = [cost for cost in recent if cost is not None]
    return {
        "q": q,
        "path": path,
        "metrics": metrics,
        "episodeCosts": episode_costs,
        "successRate": len(succeeded) / len(recent) if recent else 0,
        "averageCost": sum(succeeded) / len(succeeded) if succeeded else None,
    }


def run(grid, settings, seed):
    """Q-learning을 실행하고 화면에 보낼 결과를 만듭니다."""
    result = learn(grid, settings, seed)
    q = result.pop("q")
    values = [max(row) for row in q]
    result["path"] = grid.path_to_json(result["path"] or [])
    # 'Q값 방향' 탭용: 칸마다 최대 Q값과 그 행동 번호
    result["stateValues"] = values
    result["bestActions"] = [
        next(a for a, value in enumerate(row) if abs(value - highest) < TIE_TOLERANCE)
        for row, highest in zip(q, values)
    ]
    return result
