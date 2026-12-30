// 돈값하네 픽 v4 — 배포 전 하드게이트
// 실행: node scripts/gate.mjs  (하나라도 실패하면 종료 코드 1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (rel) => path.join(ROOT, rel);
const read = (rel) => (fs.existsSync(at(rel)) ? fs.readFileSync(at(rel), 'utf8') : '');
const size = (rel) => fs.statSync(at(rel)).size;
const kb = (bytes) => (bytes / 1024).toFixed(1) + 'KB';

const FONT = 'assets/fonts/PretendardVariable.woff2';
const HOSTS = [
  'coupang.com', 'www.coupang.com', 'link.coupang.com',
  'naver.me', 'smartstore.naver.com', 'brand.naver.com', 'kko.to', 'toss.im',
  'temu.com', 'www.temu.com', 'temu.to', 'share.temu.com',
];
// 화면의 바깥 링크로 허용하는 주소(판매 링크는 products.json에만 둔다)
const OUTLINKS = ['https://www.youtube.com/@worthbuythis', 'https://www.instagram.com/worth._.buy/'];
const PLATFORMS = ['coupang', 'naver', 'kakao', 'toss', 'temu'];
const BANNED_PHRASES = [
  '99%', '100%', '⭐ 4.9', '리뷰 1.2k', '로켓배송', '실시간 특가', '최저가', '만족도', '삶의 질 상승',
  '무조건', '완벽', '역대급', '미쳤다', '유일', '충격', '소름', '결론적으로', '여러분', '베스트', '인기 폭발',
];
// 이 파일 자신도 저장소 검색에 걸리지 않도록 조각으로 적는다
const BANNED_STRINGS = [
  ['trend', 'picklog'], ['saenghwal', 'kit'], ['carcost', 'note'], ['트렌드', '픽'], ['생활', '수첩'],
  ['카코스트', '노트'], ['한입', '테크'], ['한입', '게임'], ['오늘', '살림'], ['day', 'house'],
].map((parts) => parts.join(''));
const V3_LEFTOVERS = ['#17130f', '#e8552a', '#bf3e17', '--cream', '최신 픽'];
const IDS = [
  'search', 'search-clear', 'chips', 'list', 'empty', 'reset',
  'modal', 'modal-title', 'modal-body', 'modal-close', 'disclosure-top', 'disclosure-bottom', 'toast',
];
const UNKNOWN = '[미확인]';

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
const isTexts = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);
const dupes = (list) => [...new Set(list.filter((v, i) => list.indexOf(v) !== i))];
const tag = (p) => 'WB' + p.number;
// 상품 단위 검사는 상품이 0개일 때 저절로 통과하지 않게 한다
const perProduct = (fn) => (products.length ? products.flatMap(fn) : ['상품 데이터 없음']);
// 화면에 나가는 상품 문구
const shown = (p) => [
  p.name, p.point, p.passNote, p.why, p.compare?.before, p.compare?.after,
  ...(p.specs || []), ...(p.fit || []), ...(p.buyCheck || []),
].filter(isText);

// CSS 읽기 도구: 변수를 실제 색으로 바꾸고, 선택자가 정확히 같은 첫 규칙의 선언을 돌려준다
const vars = Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]));
const flat = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\((--[\w-]+)\)/g, (m, name) => vars[name] ?? m);
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(flat);
  return m ? m[1].replace(/\s*,\s*/g, ',') : '';
}
const needIn = (selector, parts) => parts
  .filter((part) => !rule(selector).includes(part)).map((part) => `${selector} "${part}" 없음`);

// HTML 조각과 클래스
const classesIn = (text) => new Set([...text.matchAll(/\sclass="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
const template = (id) => new RegExp(`<template id="${id}">([\\s\\S]*?)</template>`).exec(html)?.[1] ?? '';
const modalHtml = /<div id="modal"[\s\S]*?(?=<div id="toast")/.exec(html)?.[0] ?? '';
const spanText = (id) => new RegExp(`<span id="${id}">([^<]*)</span>`).exec(html)?.[1] ?? '';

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
    const miss = ['name', 'point', 'passNote', 'category', 'image', 'added', 'why'].filter((k) => !isText(p[k]));
    if (!(Number.isInteger(p.price?.now) && p.price.now > 0)) miss.push('price.now');
    if (!isText(p.price?.checked)) miss.push('price.checked');
    if (!isText(p.compare?.before)) miss.push('compare.before');
    if (!isText(p.compare?.after)) miss.push('compare.after');
    for (const k of ['fit', 'buyCheck', 'specs']) if (!isTexts(p[k])) miss.push(k);
    return miss.map((k) => `${tag(p)} ${k} 누락`);
  }),
  ok: '14개 필드 모두 있음',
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
      if (typeof link.affiliate !== 'boolean') bad.push(`${tag(p)} affiliate 값 없음`);
      const info = data.platforms?.[link.platform];
      for (const k of ['label', 'cta', 'ctaLong', 'program']) {
        if (!isText(info?.[k])) bad.push(`platforms.${link.platform}.${k} 없음`);
      }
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

check('TOP 순위·표시 조건', () => {
  const tops = products.filter((p) => p.top !== undefined && p.top !== null).map((p) => p.top);
  return {
    bad: [
      ...tops.filter((t) => ![1, 2, 3].includes(t)).map((t) => `범위 밖: ${t}`),
      ...dupes(tops).map((t) => `중복: ${t}`),
      ...(/<section id="top3"[^>]*\shidden>/.test(html) ? [] : ['#top3 기본 숨김 아님']),
      ...(/TOP3_MIN\s*=\s*6\b/.test(js) && js.includes('length < TOP3_MIN') ? [] : ['6개 미만 숨김 조건 없음']),
    ],
    ok: `상품 ${products.length}개 → ${products.length < 6 ? '숨김' : '표시'}`,
  };
});

check('과장·허위 문구(상품 데이터)', () => ({
  // 숫자로 저장된 실제 평점은 문구가 아니므로 대상이 아니다
  bad: perProduct((p) => {
    const text = [...shown(p), ...Object.values(p.summary || {}).flat()].join('\n');
    return BANNED_PHRASES.filter((w) => text.includes(w)).map((w) => `${tag(p)} "${w}"`);
  }).concat(BANNED_PHRASES.filter((w) => JSON.stringify([data.site, data.platforms, data.disclosure]).includes(w))
    .map((w) => `site·platforms "${w}"`)),
  ok: `${BANNED_PHRASES.length}종 0건`,
}));

check('과장·허위 문구(HTML·CSS·JS 고정 문자열)', () => {
  // CSS의 width:100% 같은 값은 문구가 아니므로 % 표현은 따옴표 안에서만 찾는다
  const cssText = [...css.matchAll(/"[^"]*"|'[^']*'/g)].map((m) => m[0]).join('\n');
  const find = (name, text) => BANNED_PHRASES.filter((w) => text.includes(w)).map((w) => `${name} "${w}"`);
  return {
    bad: [
      ...(html && css && js ? [] : ['검사할 파일이 비었음']),
      ...find('index.html', html),
      ...find('app.js', js),
      ...BANNED_PHRASES.filter((w) => (w.includes('%') ? cssText : css).includes(w)).map((w) => `style.css "${w}"`),
    ],
    ok: `3개 파일 × ${BANNED_PHRASES.length}종 0건`,
  };
});

check(`화면의 ${UNKNOWN}`, () => ({
  bad: [
    ...perProduct((p) => shown(p).filter((t) => t.includes(UNKNOWN)).map((t) => `${tag(p)} ${t}`)),
    ...(html.includes(UNKNOWN) ? ['index.html'] : []),
    ...(js.includes(UNKNOWN) ? ['app.js'] : []),
    // summary에는 확인 중 메모와 쓰지 않기로 한 문장이 있어 화면에서 읽지 않는다
    ...(/\bsummary\b/.test(js) ? ['app.js가 summary를 읽음'] : []),
  ],
  ok: '표시 문구·HTML·JS 0건, summary 미사용',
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
  bad: js ? ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'eval(', 'document.write'].filter((w) => js.includes(w)) : ['app.js 없음'],
  ok: 'innerHTML·eval·document.write 등 5종 0건',
}));

check('외부 자산 참조', () => {
  const external = /^\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i;
  const bad = [];
  for (const [t, name] of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    for (const [, attr, value] of t.matchAll(/\s(src|srcset|href|poster|data|action)\s*=\s*["']([^"']*)["']/gi)) {
      if (!external.test(value)) continue;
      const allowed = name.toLowerCase() === 'a' && attr.toLowerCase() === 'href' && OUTLINKS.includes(value);
      if (!allowed) bad.push(`index.html <${name} ${attr}> ${value}`);
    }
  }
  for (const [, value] of (css + html).matchAll(/url\(\s*["']?([^"')]*)/gi)) if (external.test(value)) bad.push(`url() ${value}`);
  if (/@import/i.test(css + html)) bad.push('@import');
  if (/(?:https?:)?\/\/[a-z0-9-]+\.[a-z]/i.test(js.replace(/^\s*\/\/.*$/gm, ''))) bad.push('app.js 외부 주소');
  return { bad, ok: '자산 0건, 바깥 링크는 유튜브·인스타만' };
});

check('바깥 링크 속성', () => {
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
  const bad = anchors.filter((a) => !a.includes('target="_blank"') || !a.includes('noopener noreferrer')).map((a) => `속성 누락: ${a}`);
  for (const cls of ['btn-buy', 'm-cta', 'top3-item']) {
    const a = anchors.find((x) => x.includes(`class="${cls}"`));
    if (!a || !a.includes('rel="noopener noreferrer nofollow sponsored"')) bad.push(`.${cls} rel 오류`);
  }
  for (const url of OUTLINKS) if (!html.includes(`class="link" href="${url}"`)) bad.push(`퀵링크 없음: ${url}`);
  return { bad, ok: `<a> ${anchors.length}개, 구매 링크 nofollow sponsored` };
});

check('전송량 400KB 이하(글꼴 포함)', () => {
  const files = [
    'index.html', 'assets/css/style.css', 'assets/js/app.js', 'data/products.json',
    ...['assets/img', 'assets/fonts'].flatMap((dir) => fs.readdirSync(at(dir)).map((f) => `${dir}/${f}`)),
  ];
  const total = files.reduce((sum, f) => sum + size(f), 0);
  return { bad: total <= 400 * 1024 ? [] : [`합계 ${kb(total)}`], ok: `${files.length}개 파일 ${kb(total)}` };
});

check('Pretendard 자체 호스팅', () => {
  if (!fs.existsSync(at(FONT))) return { bad: ['글꼴 파일 없음'] };
  const face = rule('@font-face');
  const isWoff2 = fs.readFileSync(at(FONT)).subarray(0, 4).toString('latin1') === 'wOF2';
  return {
    bad: [
      ...['"Pretendard Variable"', 'url("../fonts/PretendardVariable.woff2")', 'format("woff2")', 'font-weight:45 930', 'font-display:swap']
        .filter((w) => !face.includes(w)).map((w) => `@font-face ${w} 없음`),
      ...(/font-family:"Pretendard Variable",Pretendard,/.test(rule('*')) ? [] : ['글꼴 스택 오류']),
      ...(isWoff2 && size(FONT) > 50 * 1024 ? [] : [`글꼴 파일 이상: ${kb(size(FONT))}`]),
    ],
    ok: `@font-face 45~930, ${kb(size(FONT))}`,
  };
});

check('마퀴 배너', () => ({
  bad: [
    ...(/@keyframes marquee\s*\{\s*0%\s*\{transform:translateX\(0\)\}\s*100%\s*\{transform:translateX\(-50%\)\}/.test(flat) ? [] : ['@keyframes marquee 0→-50% 없음']),
    ...needIn('.bar', ['position:sticky', 'top:0', 'background:#f59e0b', 'line-height:16px', 'padding:8px 0']),
    ...needIn('.bar-track', ['animation:marquee 25s linear infinite', 'width:max-content', 'gap:32px', 'padding-right:32px']),
    ...needIn('.bar-track:hover', ['animation-play-state:paused']),
  ],
  ok: '25s linear infinite · 내용 폭 트랙 · hover 정지 · sticky top 0',
}));

check('카드 구조 훅', () => {
  const classes = classesIn(template('tpl-card'));
  const need = [
    'card', 'no', 'cat', 'rate', 'star', 'cnt', 'pic', 'name', 'point', 't-price', 't-seen',
    'ba', 'before', 'after', 'ba-text', 'specs', 'meter-name', 'meter-val', 'meter-fill', 'pass-text', 'btn-fact', 'btn-buy',
  ];
  return {
    bad: [
      ...need.filter((c) => !classes.has(c)).map((c) => `.${c} 없음`),
      ...(js.includes("'spec'") ? [] : ['.spec 생성 없음']),
      ...(js.includes('card.dataset.num = p.number') ? [] : ['data-num 없음']),
      ...(js.includes('chip.dataset.cat = name') && classesIn(template('tpl-chip')).has('chip') ? [] : ['.chip[data-cat] 없음']),
    ],
    ok: `${need.length + 1}개 클래스 · data-num · .chip[data-cat]`,
  };
});

check('모달·페이지 구조 훅', () => {
  const modal = classesIn(modalHtml);
  const page = classesIn(html);
  const needModal = [
    'modal-back', 'm-no', 'm-cat', 'm-rate', 'm-img', 'm-why', 'm-box', 'm-ba', 'before', 'after', 'ba-text', 'm-price', 'm-foot',
  ];
  const needPage = ['bar', 'bar-track', 'page', 'hero', 'brand', 'official', 'links', 'link', 'guide', 'm-cta'];
  const boxes = (modalHtml.match(/class="m-box/g) || []).length;
  return {
    bad: [
      ...needModal.filter((c) => !modal.has(c)).map((c) => `모달 .${c} 없음`),
      ...needPage.filter((c) => !page.has(c)).map((c) => `.${c} 없음`),
      ...(boxes === 2 ? [] : [`.m-box ${boxes}개`]),
      ...(/id="modal"[^>]*role="dialog"[^>]*aria-modal="true"/.test(modalHtml) ? [] : ['role=dialog 없음']),
      ...(html.includes('<footer') ? [] : ['footer 없음']),
      ...(html.includes('<span class="official">직접 확인</span>') ? [] : ['pill 문구 오류']),
    ],
    ok: `모달 ${needModal.length}종 · 페이지 ${needPage.length}종 · .m-box 2개`,
  };
});

check('할인율 막대', () => ({
  bad: [
    ...(/\.style\.width\s*=\s*p\.price\.discount\s*\+\s*'%'/.test(js) ? [] : ['막대 폭이 price.discount에서 나오지 않음']),
    ...needIn('.meter-fill', ['linear-gradient(to right,#fbbf24,#fb7185,#f43f5e)']),
    ...(/\.meter-fill[^{]*\{[^}]*width/.test(flat) ? ['CSS에 막대 폭 고정값 있음'] : []),
    ...(html.includes('정가 대비 할인율') ? [] : ['막대 이름 오류']),
  ],
  ok: `폭 ${products.map((p) => p.price.discount + '%').join('·')} · #fbbf24→#fb7185→#f43f5e`,
}));

check('v4 색 토큰·구매 버튼 그라데이션', () => {
  const colors = ['#f8fafc', '#f43f5e', '#db2777', '#0f172a', '#f59e0b'];
  return {
    bad: [
      ...colors.filter((c) => !css.toLowerCase().includes(c)).map((c) => `${c} 없음`),
      ...needIn('.btn-buy', ['linear-gradient(to right,#f43f5e,#db2777)', 'flex:1.4']),
      ...needIn('.m-cta', ['linear-gradient(to right,#f43f5e,#db2777,#e11d48)']),
    ],
    ok: `${colors.length}종 · 원본 그라데이션 유지`,
  };
});

check('레이아웃 핵심 수치', () => ({
  bad: [
    ...needIn('.page', ['max-width:440px', 'padding:24px 16px 0']),
    ...needIn('.search', ['position:sticky', 'top:48px']),
    ...needIn('.search input', ['height:48px', 'border-radius:16px']),
    ...needIn('.pic', ['width:96px', 'height:96px']),
    ...needIn('.sheet', ['max-width:420px', 'max-height:90vh', 'overflow-y:auto', 'border-radius:24px 24px 0 0']),
    ...(/\.card\{[^}]*transition:transform \.15s/.test(flat) ? [] : ['카드 전환 0.15s 아님']),
    ...(/@media \(min-width:640px\)\s*\{\s*\.modal\{align-items:center/.test(flat) ? [] : ['640px 중앙 모달 없음']),
  ],
  ok: '컬럼 440 · 검색 48 · 사진 96 · 시트 420/90vh · 전환 0.15s',
}));

check('움직임 줄이기', () => ({
  bad: [
    ...(/@media \(prefers-reduced-motion:\s*reduce\)/.test(css) ? [] : ['CSS prefers-reduced-motion 없음']),
    ...(js.includes('prefers-reduced-motion') ? [] : ['JS prefers-reduced-motion 없음']),
  ],
  ok: 'CSS·JS 모두 대응',
}));

check('검색엔진 차단', () => ({
  bad: [
    ...(html.includes('<meta name="robots" content="noindex, nofollow">') ? [] : ['noindex 메타 없음']),
    ...(/^User-agent: \*\s+Disallow: \/\s*$/.test(read('robots.txt')) ? [] : ['robots.txt 전체 차단 아님']),
    ...(fs.existsSync(at('.nojekyll')) ? [] : ['.nojekyll 없음']),
  ],
  ok: 'noindex, nofollow · Disallow: /',
}));

check('대가성 고지 일치', () => ({
  bad: [
    ...(isText(data?.disclosure) ? [] : ['disclosure 없음']),
    ...(isText(data?.disclosure) && spanText('disclosure-top') === `📢 ${data.disclosure}` ? [] : ['상단 고지 불일치']),
    ...(isText(data?.disclosure) && spanText('disclosure-bottom') === data.disclosure ? [] : ['하단 고지 불일치']),
  ],
  ok: '마퀴·하단 모두 원문 전체',
}));

check('v3 잔재', () => {
  const files = { 'index.html': html, 'style.css': css, 'app.js': js, 'products.json': json };
  return {
    bad: Object.entries(files).flatMap(([name, text]) =>
      V3_LEFTOVERS.filter((w) => text.toLowerCase().includes(w)).map((w) => `${name}: ${w}`)),
    ok: `${Object.keys(files).length}개 파일 × ${V3_LEFTOVERS.length}종 0건`,
  };
});

check('금지 문자열(다른 사이트 이름)', () => {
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

check('app.js 문법', () => {
  if (!js) return { bad: ['app.js 없음'] };
  new Function(js); // 컴파일만 하고 실행하지 않는다
  return { bad: [], ok: '컴파일 통과' };
});

check('할인율 계산', () => ({
  bad: perProduct((p) => {
    const { now, list, discount } = p.price;
    if (discount === undefined || discount === null) return [];
    if (!Number.isInteger(discount) || discount < 1 || discount > 99) return [`${tag(p)} 범위 오류: ${discount}`];
    const real = Math.floor((1 - now / list) * 100); // 소수점은 버린다
    return real === discount ? [] : [`${tag(p)} 표기 ${discount}% / 계산 ${real}%`];
  }),
  ok: products.map((p) => `${tag(p)} ${p.price.discount ?? '-'}%`).join(', '),
}));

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
console.log(`GATE PASS (${index}/${index})`);
