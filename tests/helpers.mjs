import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GridMap } from '../ui/algorithms/grid-map.js';
import { COMPARISON_MAPS } from '../ui/maps.js';

export const readText = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export const readJson = path => JSON.parse(readText(path));

export const COSTS = { base: 1, crowd: 5, slope: 3, preferred: 0.4, diagonal: false };
export const SETTINGS = { alpha: 0.4, gamma: 0.92, epsilon: 0.8, decay: 0.995, episodes: 5000, maxSteps: 300, goalReward: 100 };
export const MAPS = Object.fromEntries(COMPARISON_MAPS.map(map => [map.id, map.rows.trim().split(/\s+/)]));

export function toGrid(rows, costs = COSTS) {
  const find = mark => {
    const row = rows.findIndex(text => text.includes(mark));
    return [row, rows[row].indexOf(mark)];
  };
  const kinds = { '.': 0, S: 0, G: 0, '#': 1, C: 2, L: 3, P: 4 };
  return new GridMap(rows.map(text => [...text].map(mark => kinds[mark])), find('S'), find('G'), costs);
}

// expected에 있는 값이 actual과 같은지 확인합니다. 소수는 아주 작은 계산 오차만 허용합니다.
export function assertSame(actual, expected, where = '', tolerance = 1e-9) {
  if (Array.isArray(expected)) {
    assert.equal(actual?.length, expected.length, `${where} 길이`);
    expected.forEach((value, i) => assertSame(actual[i], value, `${where}[${i}]`, tolerance));
  } else if (expected && typeof expected === 'object') {
    for (const [key, value] of Object.entries(expected)) assertSame(actual?.[key], value, `${where}.${key}`, tolerance);
  } else if (typeof expected === 'number' && !Number.isInteger(expected)) {
    assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${where}: ${actual} ≠ ${expected}`);
  } else if (typeof expected === 'number') {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${where}: ${actual} ≠ ${expected}`);
  } else {
    assert.equal(actual, expected, where);
  }
}
