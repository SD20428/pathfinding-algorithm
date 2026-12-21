"""시드가 같으면 항상 같은 순서의 난수를 만드는 생성기 (Mulberry32).

파이썬의 random 대신 사용하는 이유: 기존 HTML 버전과 같은 난수를 써야
같은 시드에서 같은 학습 결과가 재현됩니다.
"""

MASK = 0xFFFFFFFF  # 32비트 정수 범위


def create_random(seed):
    """호출할 때마다 0 이상 1 미만의 난수를 반환하는 함수를 만듭니다."""
    state = int(seed) & MASK

    def random():
        nonlocal state
        state = (state + 0x6D2B79F5) & MASK
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & MASK
        t ^= (t + (t ^ (t >> 7)) * (t | 61)) & MASK
        return (t ^ (t >> 14)) / 4294967296

    return random
