// 복합 도심 실험과 통계가 예시 결과, 파이썬 버전과 같은지 확인합니다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { COLUMNS, analyze, parseRows, runSeed } from '../ui/algorithms/city-experiment.js';
import { COUNT, VARIABLES, explore, exploreShapes } from '../ui/algorithms/city-explore.js';
import { sha512 } from '../ui/algorithms/map-random.js';
import { erfc, signTest } from '../ui/algorithms/stats.js';
import { assertSame, readJson, readText } from './helpers.mjs';

const python = readJson('expected-python.json');
const [header, ...lines] = readText('../ui/data/city_100.csv').trim().split('\n');
const rows = parseRows(lines);

test('예시 결과의 제목과 시드', () => {
  assert.equal(header.replace('\ufeff', ''), COLUMNS.join(','));
  assert.deepEqual(rows.map(row => row.시드), rows.map((_, i) => i + 1));
});

test('예시 결과의 시드를 다시 실행하면 시간을 뺀 모든 값이 같음', () => {
  for (let i = 0; i < rows.length; i += 1000) {
    const [again] = parseRows([runSeed(100, rows[i].시드)]);
    for (const name of COLUMNS) {
      if (name.endsWith(' ms')) assert.ok(again[name] > 0);
      else assertSame(again[name], rows[i][name], `시드 ${rows[i].시드} ${name}`, 1.01e-4); // 넷째 자리 반올림 차이만 허용
    }
  }
});

test('통계: 파이썬 버전과 같은 결과', () => {
  assertSame(analyze(rows, 100), python.analyze, 'analyze', 1e-8);
  for (const expected of python.explore) {
    const actual = explore(rows, 100, expected.x, expected.y);
    if (actual.relation) actual.relation.points = actual.relation.points.slice(0, 20);
    assertSame(actual, expected, `${expected.x} / ${expected.y}`, 1.01e-4);
  }
  for (const [wins, losses, p] of python.signTest) assertSame(signTest(wins, losses), p);
  assertSame(erfc(1.9999999), erfc(2.0000001), 'erfc', 1e-8); // 계산 방법이 바뀌는 곳
});

test('모든 축을 고를 수 있고, 결과가 없어도 오류가 나지 않음', () => {
  const few = rows.slice(0, 12);
  for (const name of Object.keys(VARIABLES)) {
    const { counts } = explore(few, 100, name, COUNT).distribution.histogram;
    assert.equal(counts.reduce((a, b) => a + b), 12, name);
    assert.equal(explore(few, 100, name, name).relation.groups.reduce((n, group) => n + group.count, 0), 12, name);
  }
  assert.throws(() => explore(rows, 100, COUNT, '직선거리'));
  assert.equal(explore([], 50, '직선거리', COUNT).count, 0);
  assert.equal(analyze([], 50).count, 0);
});

test('상자그림과 히트맵: 묶음과 시드 수가 맞음', () => {
  for (const [x, y] of [['직선거리', '시간 배율: 다익스트라 ÷ A*'], ['건물 비율', 'A* 방향 전환 횟수']]) {
    const { boxes, heatmap } = exploreShapes(rows, 100, x, y);
    const { groups } = explore(rows, 100, x, y).relation;
    assert.deepEqual(boxes.map(b => [b.from, b.to, b.count]), groups.map(g => [g.from, g.to, g.count]));
    for (const b of boxes) assert.ok(b.p5 <= b.p25 && b.p25 <= b.median && b.median <= b.p75 && b.p75 <= b.p95);
    const total = heatmap.counts.flat().reduce((a, b) => a + b);
    assert.ok(total <= rows.length && total >= rows.length * 0.98, `${x}: ${total}`); // 축마다 양 끝 0.5%만 빠집니다.
  }
  for (const name of Object.keys(VARIABLES)) {
    assert.ok(exploreShapes(rows.slice(0, 12), 100, name, name).heatmap.counts.flat().some(Boolean), name);
  }
  assert.deepEqual(exploreShapes([], 50, '직선거리', 'A* 비용'), {});
  assert.deepEqual(exploreShapes(rows, 100, '직선거리', COUNT), {});
});

test('SHA-512', () => {
  for (const text of ['', '도심 위치/1', 'a'.repeat(111), 'a'.repeat(112), 'a'.repeat(300)]) {
    assert.equal(Buffer.from(sha512(new TextEncoder().encode(text))).toString('hex'), createHash('sha512').update(text).digest('hex'));
  }
});
