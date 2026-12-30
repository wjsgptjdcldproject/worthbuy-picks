// 배포 반영 확인 — 라이브 상품 데이터가 로컬과 같아질 때까지 10초 간격으로 조회한다(읽기만 함)
// 실행: node scripts/deploy-check.mjs [--timeout 180]
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { PRODUCTS, readJson, parseArgs, run } from './lib/common.mjs';

const INTERVAL = 10;
const PAGES = ['', 'index.html', 'assets/js/app.js'];

// 달라진 곳을 사람이 읽을 수 있게 줄인다
function describe(local, live) {
  const lines = [
    `상품 수: 라이브 ${live.products?.length ?? '-'}개 / 로컬 ${local.products.length}개`,
    `updated: 라이브 ${live.updated ?? '-'} / 로컬 ${local.updated}`,
  ];
  const find = (data, number) => data.products?.find((p) => p.number === number);
  for (const number of new Set([...local.products, ...(live.products ?? [])].map((p) => p.number))) {
    const [a, b] = [find(local, number), find(live, number)];
    if (!b) lines.push(`${number}번: 라이브에 없음`);
    else if (!a) lines.push(`${number}번: 로컬에 없음`);
    else {
      const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !isDeepStrictEqual(a[k], b[k]));
      if (keys.length) lines.push(`${number}번 다른 필드: ${keys.join(', ')}`);
    }
  }
  const top = [...new Set([...Object.keys(local), ...Object.keys(live)])]
    .filter((k) => k !== 'products' && k !== 'updated' && !isDeepStrictEqual(local[k], live[k]));
  if (top.length) lines.push(`그 밖의 다른 항목: ${top.join(', ')}`);
  return lines;
}

run(async () => {
  const args = parseArgs(process.argv.slice(2), { values: ['timeout'] });
  const timeout = Number(args.timeout ?? 180);
  if (!(timeout > 0)) throw new Error(`--timeout은 양수(초)여야 합니다: ${args.timeout}`);

  const local = readJson(PRODUCTS);
  const base = new URL(local.site.url);
  const deadline = Date.now() + timeout * 1000;
  const left = () => deadline - Date.now();

  async function get(rel) {
    const url = new URL(rel, base);
    url.searchParams.set('check', Date.now()); // 중간 캐시를 피한다
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(Math.max(1000, Math.min(15000, left()))) });
    if (!res.ok) throw new Error(`${rel || '/'} HTTP ${res.status}`);
    return res.text();
  }

  // 문제 목록을 돌려준다. 비어 있으면 반영 완료
  async function attempt() {
    const [data, ...pages] = await Promise.allSettled([get(PRODUCTS).then(JSON.parse), ...PAGES.map(get)]);
    const bad = pages.filter((r) => r.status === 'rejected').map((r) => `조회 실패: ${r.reason.message}`);
    if (data.status === 'rejected') bad.push(`${PRODUCTS} 조회 실패: ${data.reason.message}`);
    else if (!isDeepStrictEqual(data.value, local)) bad.push(...describe(local, data.value));
    return bad;
  }

  console.log(`확인 대상: ${base.href} (최대 ${timeout}초)`);
  for (let n = 1; ; n += 1) {
    const bad = await attempt();
    if (!bad.length) {
      console.log(`[${n}회] HTTP 200 · 상품 ${local.products.length}개 · updated ${local.updated} 일치`);
      console.log('DEPLOY OK');
      return;
    }
    console.log(`[${n}회] 아직 반영 전`);
    if (left() <= INTERVAL * 1000) {
      console.log('DEPLOY 미반영 — 시간 초과. 현재 차이:');
      bad.forEach((b) => console.log(`  - ${b}`));
      process.exitCode = 1;
      return;
    }
    await sleep(INTERVAL * 1000);
  }
});
