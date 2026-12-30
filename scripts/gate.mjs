// 배포 전 하드게이트: node scripts/gate.mjs
// 하나라도 실패하면 exit 1, 모두 통과하면 마지막 줄에 GATE PASS 를 출력한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KB = 1024;
const MAX_IMAGE = 200 * KB;
const MAX_TOTAL = 400 * KB;

const PLATFORMS = ['coupang', 'naver', 'kakao', 'toss'];
const HOSTS = [
  'coupang.com', 'www.coupang.com', 'link.coupang.com',
  'naver.me', 'smartstore.naver.com', 'brand.naver.com',
  'kko.to', 'toss.im'
];
const REQUIRED_IDS = [
  'search', 'search-clear', 'chips', 'top3', 'top3-list', 'count', 'list', 'empty', 'reset',
  'modal', 'modal-title', 'modal-body', 'modal-close', 'disclosure-top', 'disclosure-bottom', 'cadence'
];

// 검사 목록이 전체 검색에 스스로 걸리지 않도록 글자를 나눠 적고 실행할 때 붙인다.
const join = (list) => list.map((parts) => parts.join(''));
const BANNED_PHRASES = join([
  ['99', '%'], ['⭐ ', '4.9'], ['최저가', ' 보장'], ['무조', '건'], ['완', '벽'], ['100', '%'],
  ['역대', '급'], ['미쳤', '다'], ['유', '일'], ['충', '격'], ['소', '름'], ['결론', '적으로'],
  ['여러', '분'], ['베스', '트'], ['인기', ' 폭발']
]);
const BANNED_NAMES = join([
  ['trendpick', 'log'], ['saengh', 'walkit'], ['carcost', 'note'], ['트렌', '드픽'], ['생활', '수첩'],
  ['카코', '스트노트'], ['한입', '테크'], ['한입', '게임'], ['오늘', '살림'], ['day', 'house']
]);
const UNKNOWN = '[미확인]';
const TOP_SHORT = '쿠팡 파트너스·네이버 쇼핑 커넥트 활동으로 수수료를 받습니다.';

const abs = (file) => path.join(ROOT, file);
const read = (file) => fs.readFileSync(abs(file), 'utf8');
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isInt = (value) => Number.isInteger(value);
const kb = (bytes) => (bytes / KB).toFixed(1) + 'KB';
const label = (item, index) => (item && isText(item.number) ? item.number : `${index + 1}번째`);

function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function duplicates(values) {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

// 객체 안의 모든 문자열을 [경로, 값]으로 펼친다.
function strings(value, trail) {
  if (typeof value === 'string') return [[trail, value]];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => strings(child, `${trail}.${key}`));
  }
  return [];
}

const results = [];

// run() 은 { problems, ok } 를 돌려준다. problems 가 비어 있으면 통과.
function check(title, run) {
  let problems;
  let ok = '';
  try {
    ({ problems, ok } = run());
  } catch (error) {
    problems = [`검사 중 오류: ${error.message}`];
  }
  const pass = problems.length === 0;
  results.push(pass);
  console.log(`${pass ? '[PASS]' : '[FAIL]'} ${results.length}. ${title} — ${pass ? ok : problems.join(' / ')}`);
}

let data = null;

// 상품을 하나씩 검사해 문제를 모은다.
function eachProduct(inspect) {
  if (!data || !Array.isArray(data.products)) throw new Error('상품 데이터를 읽지 못했습니다');
  return data.products.flatMap((item, index) =>
    inspect(item || {}).map((problem) => `${label(item, index)}: ${problem}`));
}

check('products.json 파싱', () => {
  data = JSON.parse(read('data/products.json'));
  return {
    problems: Array.isArray(data.products) ? [] : ['products 배열이 없음'],
    ok: `상품 ${data.products?.length}개`
  };
});

check('번호 형식·중복·id 일치', () => {
  const problems = eachProduct((item) => [
    ...(typeof item.number === 'string' && /^[0-9]{2}$/.test(item.number) ? [] : ['number 가 두 자리 숫자 문자열이 아님']),
    ...(item.id === item.number ? [] : [`id(${item.id})와 number(${item.number})가 다름`])
  ]);
  const numbers = data.products.map((item) => item?.number);
  problems.push(...duplicates(numbers).map((number) => `번호 중복: ${number}`));
  return { problems, ok: `${numbers.join(', ')} · 중복 0` };
});

check('필수 필드', () => ({
  problems: eachProduct((item) => {
    const missing = ['name', 'point', 'passNote', 'category', 'image']
      .filter((key) => !isText(item[key])).map((key) => `${key} 비어 있음`);
    if (!isDate(item.added)) missing.push('added 가 YYYY-MM-DD 날짜가 아님');
    if (!isInt(item.price?.now) || item.price.now <= 0) missing.push('price.now 가 양의 정수가 아님');
    if (!isDate(item.price?.checked)) missing.push('price.checked 가 YYYY-MM-DD 날짜가 아님');
    const pros = item.summary?.pros;
    if (!Array.isArray(pros) || !pros.some(isText)) missing.push('summary.pros 가 1개 미만');
    return missing;
  }),
  ok: '이름·장점·패스 조건·카테고리·이미지·날짜·가격·요약 모두 있음'
}));

check('카테고리', () => {
  const allowed = (data?.categories ?? []).filter((name) => name !== '전체');
  return {
    problems: eachProduct((item) => (allowed.includes(item.category) ? [] : [`목록에 없는 카테고리 "${item.category}"`])),
    ok: `허용 ${allowed.join('·')}`
  };
});

check('판매처 링크', () => {
  const hosts = [];
  const problems = eachProduct((item) => {
    const links = Array.isArray(item.links) ? item.links : [];
    const found = links.length >= 1 && links.length <= 3 ? [] : [`links 가 ${links.length}개 (1~3개 필요)`];
    links.forEach((link, index) => {
      const where = `links[${index}]`;
      if (!PLATFORMS.includes(link?.platform)) found.push(`${where} platform "${link?.platform}" 불가`);
      if (!isText(link?.url) || !link.url.startsWith('https://') || !URL.canParse(link.url)) {
        found.push(`${where} url 이 https 주소가 아님`);
        return;
      }
      const { hostname } = new URL(link.url);
      if (HOSTS.includes(hostname)) hosts.push(hostname);
      else found.push(`${where} 허용되지 않은 호스트 ${hostname}`);
    });
    return found;
  });
  return { problems, ok: `${hosts.length}개 · ${[...new Set(hosts)].join(', ')}` };
});

check('상품 이미지 파일(200KB 이하)', () => {
  const sizes = [];
  const problems = eachProduct((item) => {
    if (!isText(item.image)) return ['image 비어 있음'];
    const file = path.resolve(ROOT, item.image);
    if (!file.startsWith(ROOT + path.sep)) return [`사이트 폴더 밖 경로 ${item.image}`];
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return [`파일 없음 ${item.image}`];
    const { size } = fs.statSync(file);
    sizes.push(`${path.basename(file)} ${kb(size)}`);
    return size <= MAX_IMAGE ? [] : [`${item.image} ${kb(size)} 초과`];
  });
  return { problems, ok: sizes.join(', ') };
});

check('TOP 3 순위', () => {
  const problems = eachProduct((item) =>
    (item.top == null || (isInt(item.top) && item.top >= 1 && item.top <= 3) ? [] : [`top 값 ${item.top} (1~3만 가능)`]));
  const tops = data.products.map((item) => item?.top).filter((top) => top != null);
  problems.push(...duplicates(tops).map((top) => `top ${top} 중복`));
  return { problems, ok: `지정 ${tops.length}개 · 중복 0` };
});

check('상품 문구 금지 표현', () => ({
  problems: eachProduct((item) => {
    const { name, point, passNote, summary } = item;
    return strings({ name, point, passNote, summary }, '').flatMap(([trail, text]) =>
      BANNED_PHRASES.filter((phrase) => text.includes(phrase)).map((phrase) => `${trail.slice(1)} 에 "${phrase}"`));
  }),
  ok: `${BANNED_PHRASES.length}개 표현 0건`
}));

check(`이름·장점·패스 조건에 ${UNKNOWN} 없음`, () => ({
  problems: eachProduct((item) => ['name', 'point', 'passNote']
    .filter((key) => String(item[key]).includes(UNKNOWN)).map((key) => `${key} 에 ${UNKNOWN}`)),
  ok: '0건'
}));

check('index.html 필수 id', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  return {
    problems: [
      ...REQUIRED_IDS.filter((id) => !ids.includes(id)).map((id) => `#${id} 없음`),
      ...duplicates(ids).map((id) => `#${id} 중복`)
    ],
    ok: `${REQUIRED_IDS.length}개 모두 있음 · 중복 0`
  };
});

check('app.js 위험 API', () => {
  const js = read('assets/js/app.js');
  return {
    problems: ['innerHTML', 'eval(', 'document.write'].filter((word) => js.includes(word)).map((word) => `${word} 사용`),
    ok: 'innerHTML·eval(·document.write 0건'
  };
});

check('외부 자산 참조', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const css = read('assets/css/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const js = read('assets/js/app.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const remote = '(?:https?:)?//';
  // xmlns 는 네임스페이스 이름일 뿐 요청이 아니므로 src·href 계열 속성만 본다.
  const rules = [
    ['index.html', html, new RegExp(`\\s(?:src|srcset|href|poster|action|data)\\s*=\\s*["']?\\s*${remote}[^"'\\s>]*`, 'gi')],
    ['index.html', html, new RegExp(`url\\(\\s*["']?${remote}[^)]*`, 'gi')],
    ['style.css', css, new RegExp(`url\\(\\s*["']?${remote}[^)]*`, 'gi')],
    ['style.css', css, /@import[^;]*/gi],
    ['app.js', js, new RegExp(`["'\`]${remote}(?!www\\.w3\\.org/)[^"'\`]*`, 'gi')]
  ];
  return {
    problems: rules.flatMap(([file, text, rule]) => (text.match(rule) ?? []).map((hit) => `${file}: ${hit.trim()}`)),
    ok: 'index.html·style.css·app.js 0건'
  };
});

// 방문자에게 전송되는 파일: html + css + js + json + 이미지
function shippedFiles() {
  const walk = (dir) => fs.readdirSync(abs(dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(file) : [file];
  });
  return ['index.html', ...walk('assets'), ...walk('data')];
}

check('전송량 합계(400KB 이하)', () => {
  const files = shippedFiles();
  const total = files.reduce((sum, file) => sum + fs.statSync(abs(file)).size, 0);
  return {
    problems: total <= MAX_TOTAL ? [] : [`${kb(total)} 초과`],
    ok: `${files.length}개 파일 ${kb(total)}`
  };
});

check('상품 수·할인율', () => {
  const problems = eachProduct(({ price }) => {
    const discount = price?.discount;
    return discount == null || (isInt(discount) && discount >= 1 && discount <= 99) ? [] : [`discount ${discount} (1~99 정수만 가능)`];
  });
  if (data.products.length < 1) problems.push('상품이 없음');
  return { problems, ok: `${data.products.length}개 · 할인율 정상` };
});

check('사이트 파일 금지 문자열', () => {
  const files = [...shippedFiles().filter((file) => /\.(html|css|js|json|svg)$/.test(file)), 'README.md', 'robots.txt'];
  return {
    problems: files.flatMap((file) => {
      const text = read(file);
      // CSS 의 백분율 값은 문구가 아니므로 이름만 본다.
      const words = file.endsWith('.css') ? BANNED_NAMES : [...BANNED_NAMES, ...BANNED_PHRASES];
      return words.filter((word) => text.includes(word)).map((word) => `${file} 에 "${word}"`);
    }),
    ok: `${files.length}개 파일 0건`
  };
});

check('대가성 고지 일치', () => {
  const html = read('index.html');
  const text = data?.disclosure;
  if (!isText(text)) return { problems: ['disclosure 비어 있음'], ok: '' };
  const short = isText(data.site?.topShort) ? data.site.topShort : TOP_SHORT;
  const expected = { 'disclosure-top': short, 'disclosure-bottom': text };
  return {
    problems: Object.entries(expected)
      .filter(([id, words]) => !html.includes(`id="${id}">${words}<`)).map(([id]) => `#${id} 문구가 기준과 다름`),
    ok: '상단 짧은 문구·하단 전체 문장 일치'
  };
});

check('app.js 문법', () => {
  // 실행하지 않고 컴파일만 해서 빈 화면이 배포되는 일을 막는다.
  new Function(read('assets/js/app.js'));
  return { problems: [], ok: '컴파일 오류 0' };
});

const failed = results.filter((pass) => !pass).length;
if (failed) {
  console.log(`GATE FAIL (${failed}/${results.length})`);
  process.exit(1);
}
console.log('GATE PASS');
