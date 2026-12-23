// 여러 화면이 함께 쓰는 도구: 평균, 표, CSV 저장, 중지할 수 있는 반복 실행

export const mean = values => values.reduce((a, b) => a + b, 0) / values.length;

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const round = (value, digits = 2) => Number(value.toFixed(digits));

// 시간은 0.01ms보다 짧을 수도 있어 자릿수 대신 유효숫자 3개로 표시합니다.
export const formatMs = value => value.toLocaleString(undefined, { maximumSignificantDigits: 3 });

// 입력 칸의 숫자를 허용 범위의 정수로 맞추고, 고친 값을 화면에도 보여 줍니다.
export function readInteger(id) {
  const input = document.getElementById(id);
  const low = input.min === '' ? -Infinity : Number(input.min);
  const high = input.max === '' ? Infinity : Number(input.max);
  const number = input.value.trim() === '' ? NaN : Math.floor(Number(input.value));
  const value = Number.isFinite(number) ? Math.max(low, Math.min(high, number)) : Number(input.defaultValue);
  input.value = value;
  return value;
}

// rows: 이름이 같은 객체의 목록. 이름이 표의 제목이 됩니다.
export function fillTable(table, rows) {
  table.replaceChildren();
  if (!rows.length) return;
  const header = table.createTHead().insertRow();
  for (const name of Object.keys(rows[0])) {
    const cell = document.createElement('th');
    cell.textContent = name;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of Object.values(row)) {
      line.insertCell().textContent = typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : value;
    }
  }
}

export function saveCsv(rows, name) {
  const quote = value => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value);
  downloadCsv([Object.keys(rows[0]), ...rows.map(row => Object.values(row))].map(line => line.map(quote).join(',')), name);
}

// lines: CSV의 줄 목록
export function downloadCsv(lines, name) {
  const link = document.createElement('a');
  // 맨 앞의 BOM 문자가 있어야 엑셀에서 한글이 깨지지 않습니다.
  link.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }));
  link.download = name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// 작업을 하나씩 실행합니다. 실행하는 동안 중지 버튼만 남기고 화면을 잠그며, 끝난 결과만 돌려줍니다.
export async function runJobs({ jobs, work, onProgress, stopButton }) {
  const others = [...document.querySelectorAll('#modes, main button, main input, main select, #grid')]
    .filter(part => part !== stopButton && !part.disabled);
  const setLocked = locked => {
    for (const part of others) {
      if ('disabled' in part) part.disabled = locked;
      else part.inert = locked;
    }
    stopButton.disabled = !locked;
  };
  let stopped = false;
  stopButton.onclick = () => {
    stopped = true;
    stopButton.disabled = true;
  };
  setLocked(true);
  const results = [];
  try {
    for (const job of jobs) {
      if (stopped) break;
      onProgress(job, results.length);
      results.push({ job, result: await work(job) });
    }
  } finally {
    setLocked(false);
  }
  return results;
}
