// 오프라인용 파일 목록과 앱 설정이 실제 파일과 맞는지 확인합니다.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { readJson, readText } from './helpers.mjs';

const ui = new URL('../ui/', import.meta.url);

test('sw.js의 목록에 ui 폴더의 모든 파일이 있음', () => {
  const listed = [...readText('../ui/sw.js').matchAll(/^ {2}'(.+)',$/gm)].map(match => match[1]);
  const files = readdirSync(ui, { recursive: true })
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => name !== 'sw.js' && statSync(new URL(name, ui)).isFile());
  assert.deepEqual(listed.sort(), ['./', ...files].sort());
});

test('manifest의 아이콘이 있음', () => {
  for (const { src } of readJson('../ui/manifest.webmanifest').icons) assert.ok(existsSync(new URL(src, ui)), src);
});
