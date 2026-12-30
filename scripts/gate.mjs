// 돈값하네 픽 v3 — 빌드 하드게이트 20항
// 실행: node scripts/gate.mjs  (하나라도 실패하면 종료 코드 1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (rel) => path.join(ROOT, rel);
const read = (rel) => (fs.existsSync(at(rel)) ? fs.readFileSync(at(rel), 'utf8') : '');
const size = (rel) => fs.statSync(at(rel)).size;
const kb = (bytes) => (bytes / 1024).toFixed(1) + 'KB';

const HOSTS = [
  'coupang.com', 'www.coupang.com', 'link.coupang.com',
  'naver.me', 'smartstore.naver.com', 'brand.naver.com', 'kko.to', 'toss.im',
];
const PLATFORMS = ['coupang', 'naver', 'kakao', 'toss'];
const BANNED_PHRASES = [
  '99%', '⭐ 4.9', '최저가 보장', '무조건', '완벽', '100%', '역대급', '미쳤다', '유일',
  '충격', '소름', '결론적으로', '여러분', '베스트', '인기 폭발',
];
// 이 파일 자신도 저장소 검색에 걸리지 않도록 조각으로 적는다
const BANNED_STRINGS = [
  ['trend', 'picklog'], ['saenghwal', 'kit'], ['carcost', 'note'], ['트렌드', '픽'], ['생활', '수첩'],
  ['카코스트', '노트'], ['한입', '테크'], ['한입', '게임'], ['오늘', '살림'], ['day', 'house'],
].map((parts) => parts.join(''));
const IDS = [
  'search', 'search-clear', 'chips', 'top3', 'top3-list', 'count', 'list', 'empty', 'reset',
  'modal', 'modal-title', 'modal-body', 'modal-close', 'disclosure-top', 'disclosure-bottom', 'cadence',
];
const TOP_NOTICE = '쿠팡 파트너스·네이버 쇼핑 커넥트 활동으로 수수료를 받습니다.';

const html = read('index.html');
const css = read('assets/css/style.css');
const js = read('assets/js/app.js');
const json = read('data/products.json');

let data = null;
let parseError = '';
try {
  data = JSON.parse(json);
} catch (e) {
  parseError = e.message;
}
const products = data && Array.isArray(data.products) ? data.products : [];

let failed = 0;
let index = 0;

// fn은 { bad: 문제 목록, ok: 통과 근거 }를 돌려준다
function check(title, fn) {
  index += 1;
  let bad;
  let ok = '';
  try {
    ({ bad, ok } = fn());
  } catch (e) {
    bad = ['검사 중 오류: ' + e.message];
  }
  if (bad.length) failed += 1;
  console.log(`[${bad.length ? 'FAIL' : 'PASS'}] ${index}. ${title} — ${bad.length ? bad.join(' / ') : ok}`);
}

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const dupes = (list) => [...new Set(list.filter((v, i) => list.indexOf(v) !== i))];
const tag = (p) => 'WB' + p.number;
// 상품 단위 검사는 상품이 0개일 때 저절로 통과하지 않게 한다
const perProduct = (fn) => (products.length ? products.flatMap(fn) : ['상품 데이터 없음']);

check('products.json 파싱', () => ({
  bad: parseError ? [parseError] : (products.length ? [] : ['products 배열이 비었거나 없음']),
  ok: `상품 ${products.length}개`,
}));

check('번호 형식·중복·id 일치', () => {
  const bad = perProduct((p) => [
    ...(typeof p.number === 'string' && /^[0-9]{2}$/.test(p.number) ? [] : [`번호 형식 오류: ${p.number}`]),
    ...(p.id === p.number ? [] : [`id 불일치: ${p.id} / ${p.number}`]),
  ]);
  bad.push(...dupes(products.map((p) => p.number)).map((n) => `번호 중복: ${n}`));
  return { bad, ok: products.map((p) => p.number).join(', ') };
});

check('필수 필드', () => ({
  bad: perProduct((p) => {
    const miss = ['name', 'point', 'passNote', 'category', 'image', 'added'].filter((k) => !isText(p[k]));
    if (!(Number.isInteger(p.price?.now) && p.price.now > 0)) miss.push('price.now');
    if (!isText(p.price?.checked)) miss.push('price.checked');
    if (!(Array.isArray(p.summary?.pros) && p.summary.pros.length && p.summary.pros.every(isText))) miss.push('summary.pros');
    return miss.map((k) => `${tag(p)} ${k} 누락`);
  }),
  ok: '9개 필드 모두 있음',
}));

check('카테고리', () => {
  const allowed = (data?.categories || []).filter((c) => c !== '전체');
  return {
    bad: perProduct((p) => (allowed.includes(p.category) ? [] : [`${tag(p)} 허용 밖: ${p.category}`])),
    ok: `허용 ${allowed.join('·')}`,
  };
});

check('판매 링크', () => ({
  bad: perProduct((p) => {
    const links = Array.isArray(p.links) ? p.links : [];
    const bad = links.length >= 1 && links.length <= 3 ? [] : [`${tag(p)} 링크 ${links.length}개`];
    for (const link of links) {
      if (!PLATFORMS.includes(link.platform)) bad.push(`${tag(p)} 플랫폼 오류: ${link.platform}`);
      if (!URL.canParse(link.url)) {
        bad.push(`${tag(p)} URL 오류: ${link.url}`);
        continue;
      }
      const url = new URL(link.url);
      if (url.protocol !== 'https:') bad.push(`${tag(p)} https 아님`);
      if (!HOSTS.includes(url.hostname)) bad.push(`${tag(p)} 허용 밖 호스트: ${url.hostname}`);
    }
    return bad;
  }),
  ok: products.map((p) => `${tag(p)} ${p.links.map((l) => new URL(l.url).hostname).join('+')}`).join(', '),
}));

check('상품 이미지', () => ({
  bad: perProduct((p) => {
    if (!isText(p.image) || !fs.existsSync(at(p.image))) return [`${tag(p)} 파일 없음: ${p.image}`];
    return size(p.image) <= 200 * 1024 ? [] : [`${tag(p)} 용량 초과: ${kb(size(p.image))}`];
  }),
  ok: products.map((p) => `${tag(p)} ${kb(size(p.image))}`).join(', '),
}));

check('TOP 순위', () => {
  const tops = products.filter((p) => p.top !== undefined && p.top !== null).map((p) => p.top);
  return {
    bad: [
      ...tops.filter((t) => ![1, 2, 3].includes(t)).map((t) => `범위 밖: ${t}`),
      ...dupes(tops).map((t) => `중복: ${t}`),
    ],
    ok: products.map((p) => `${tag(p)}→${p.top ?? '-'}`).join(', '),
  };
});

check('과장·허위 문구', () => ({
  bad: perProduct((p) => {
    const text = [p.name, p.point, p.passNote, ...Object.values(p.summary || {}).flat()].join('\n');
    return BANNED_PHRASES.filter((w) => text.includes(w)).map((w) => `${tag(p)} "${w}"`);
  }),
  ok: `${BANNED_PHRASES.length}종 0건`,
}));

check('카드 문구의 [미확인]', () => ({
  bad: perProduct((p) => ['name', 'point', 'passNote']
    .filter((k) => String(p[k]).includes('[미확인]')).map((k) => `${tag(p)} ${k}`)),
  ok: 'name·point·passNote 0건',
}));

check('필수 id', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  return {
    bad: [
      ...IDS.filter((id) => !ids.includes(id)).map((id) => `없음: ${id}`),
      ...dupes(ids).map((id) => `중복: ${id}`),
    ],
    ok: `${IDS.length}개 존재, 중복 0`,
  };
});

check('위험 DOM API', () => ({
  bad: js ? ['innerHTML', 'eval(', 'document.write'].filter((w) => js.includes(w)) : ['app.js 없음'],
  ok: 'innerHTML·eval·document.write 0건',
}));

check('외부 자산 참조', () => {
  const rules = [/https?:\/\//i, /(?:src|href)\s*=\s*["']\/\//i, /url\(\s*["']?\/\//i, /@import/i];
  const files = { 'index.html': html, 'style.css': css, 'app.js': js };
  return {
    bad: Object.entries(files).flatMap(([name, text]) => {
      if (!text) return [`${name} 없음`];
      return rules.map((re) => text.match(re)).filter(Boolean).map((m) => `${name}: ${m[0]}`);
    }),
    ok: 'index.html·style.css·app.js 0건',
  };
});

check('전송량 400KB 이하', () => {
  const files = [
    'index.html', 'assets/css/style.css', 'assets/js/app.js', 'data/products.json',
    ...fs.readdirSync(at('assets/img')).map((f) => 'assets/img/' + f),
  ];
  const total = files.reduce((sum, f) => sum + size(f), 0);
  return { bad: total <= 400 * 1024 ? [] : [`합계 ${kb(total)}`], ok: `${files.length}개 파일 ${kb(total)}` };
});

check('상품 수·할인율', () => ({
  bad: perProduct((p) => {
    const d = p.price?.discount;
    if (d === undefined || d === null) return [];
    return Number.isInteger(d) && d >= 1 && d <= 99 ? [] : [`${tag(p)} 할인율 오류: ${d}`];
  }),
  ok: `${products.length}개, 할인율 ${products.map((p) => p.price.discount ?? '-').join('·')}`,
}));

check('금지 문자열', () => {
  const files = [
    'index.html', 'assets/css/style.css', 'assets/js/app.js', 'data/products.json',
    'scripts/gate.mjs', 'README.md', 'robots.txt', 'assets/img/favicon.svg',
  ];
  return {
    bad: files.flatMap((f) => {
      if (!fs.existsSync(at(f))) return [`${f} 없음`];
      const text = read(f).toLowerCase();
      return BANNED_STRINGS.filter((w) => text.includes(w.toLowerCase())).map((w) => `${f}: ${w}`);
    }),
    ok: `${files.length}개 파일, ${BANNED_STRINGS.length}종 0건`,
  };
});

check('대가성 고지 일치', () => ({
  bad: [
    ...(html.includes(`id="disclosure-top">${TOP_NOTICE}<`) ? [] : ['상단 고지 불일치']),
    ...(isText(data?.disclosure) && html.includes(`id="disclosure-bottom">${data.disclosure}<`) ? [] : ['하단 고지 불일치']),
  ],
  ok: '상단·하단 문구 일치',
}));

check('app.js 문법', () => {
  if (!js) return { bad: ['app.js 없음'] };
  new Function(js); // 컴파일만 하고 실행하지 않는다
  return { bad: [], ok: '컴파일 통과' };
});

check('v3 디자인 토큰', () => {
  const vars = ['--ink', '--cream', '--accent-deep', '--trust', '--warn-soft'];
  return {
    bad: [
      ...vars.filter((v) => !new RegExp(`${v}\\s*:`).test(css)).map((v) => `${v} 없음`),
      ...['#17130f', '#bf3e17'].filter((c) => !css.toLowerCase().includes(c)).map((c) => `${c} 없음`),
      ...(/@media[^{]*prefers-reduced-motion/.test(css) ? [] : ['prefers-reduced-motion 없음']),
    ],
    ok: `변수 ${vars.length}종·색 2종·reduced-motion 있음`,
  };
});

check('v3 구조 훅', () => {
  const classes = new Set([...html.matchAll(/\sclass="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  const need = ['hero', 'verdict', 'media', 'btn-summary', 'btn-buy', 'chip', 'thumb', 'brand-name'];
  return { bad: need.filter((c) => !classes.has(c)).map((c) => `${c} 없음`), ok: need.join('·') };
});

check('시드 수치 불변', () => {
  const seed = JSON.parse(read('SEED_PRODUCTS.json')).products;
  const pick = (p) => ({
    number: p?.number, name: p?.name,
    'price.now': p?.price?.now, 'price.list': p?.price?.list, 'price.discount': p?.price?.discount,
    'links[0].url': p?.links?.[0]?.url, 'review.count': p?.review?.count, 'review.rating': p?.review?.rating,
  });
  const bad = seed.flatMap((s) => {
    const now = products.find((p) => p.number === s.number);
    if (!now) return [`WB${s.number} 없음`];
    const [a, b] = [pick(s), pick(now)];
    return Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => `WB${s.number} ${k}: ${a[k]} → ${b[k]}`);
  });
  // 시드 이후에 추가한 상품은 대조할 원본이 없으므로 개수만 알린다
  const added = products.filter((p) => !seed.some((s) => s.number === p.number)).length;
  return { bad, ok: `${seed.length}개 상품 × 8필드 일치` + (added ? `, 시드 이후 추가 ${added}개는 대조 제외` : '') };
});

if (failed) {
  console.log(`GATE FAIL (${failed}/${index})`);
  process.exit(1);
}
console.log('GATE PASS');
