// 새 상품 등록 — 번호를 자동으로 배정하고 data/ 3개 파일을 함께 갱신한다
// 실행: node scripts/register-product.mjs --draft drafts/WB04.json [--image <파일>] [--dry-run] [--no-gate]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT, at, PRODUCTS, NUMBER_SEQ, UPLOADS, isText, today, readJson, writeJson, emptyUploads, parseArgs, gateRules, run,
} from './lib/common.mjs';

const MAX_IMAGE = 200 * 1024;
const MAX_TOTAL = 400 * 1024;
const UNKNOWN = '[미확인]';
const kb = (bytes) => (bytes / 1024).toFixed(1) + 'KB';
const isTexts = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

function nextNumber(products, seq) {
  if (!/^\d{2}$/.test(seq.lastIssued)) throw new Error(`${NUMBER_SEQ}의 lastIssued 형식 오류: ${seq.lastIssued}`);
  const next = Math.max(Number(seq.lastIssued), ...products.map((p) => Number(p.number))) + 1;
  if (next > 99) throw new Error('두 자리 번호(01~99)를 모두 썼습니다. 번호 체계를 먼저 넓혀야 합니다');
  return String(next).padStart(2, '0');
}

// gate.mjs의 상품 단위 검사와 같은 규칙. 문제 목록을 돌려준다
function validate(p, data) {
  const rules = gateRules();
  const bad = [];

  for (const k of ['name', 'point', 'passNote', 'category', 'image', 'added', 'why']) if (!isText(p[k])) bad.push(`${k} 누락`);
  for (const k of ['fit', 'buyCheck', 'specs']) if (!isTexts(p[k])) bad.push(`${k}: 비어 있지 않은 문자열 배열이어야 함`);
  for (const k of ['before', 'after']) if (!isText(p.compare?.[k])) bad.push(`compare.${k} 누락`);
  if (isText(p.added) && !isDate(p.added)) bad.push(`added 날짜 형식 오류: ${p.added}`);

  const { now, list, discount, checked } = p.price || {};
  if (!(Number.isInteger(now) && now > 0)) bad.push('price.now: 양의 정수여야 함');
  if (!isText(checked)) bad.push('price.checked 누락');
  else if (!isDate(checked)) bad.push(`price.checked 날짜 형식 오류: ${checked}`);
  if (discount !== undefined && discount !== null) {
    if (!Number.isInteger(discount) || discount < 1 || discount > 99) {
      bad.push(`price.discount: 1~99 정수여야 함 (${discount})`);
    } else {
      const real = Math.floor((1 - now / list) * 100);
      if (real !== discount) bad.push(`price.discount ${discount}% / 계산 ${real}% 불일치`);
    }
  }

  const allowed = (data.categories || []).filter((c) => c !== '전체');
  if (isText(p.category) && !allowed.includes(p.category)) bad.push(`category 허용 밖: ${p.category} (허용 ${allowed.join('·')})`);

  const links = Array.isArray(p.links) ? p.links : [];
  if (links.length < 1 || links.length > 3) bad.push(`links: 1~3개여야 함 (${links.length}개)`);
  links.forEach((link, i) => {
    const name = `links[${i}]`;
    if (!rules.platforms.includes(link?.platform)) bad.push(`${name}.platform 오류: ${link?.platform}`);
    else {
      for (const k of ['label', 'cta', 'ctaLong', 'program']) {
        if (!isText(data.platforms?.[link.platform]?.[k])) bad.push(`platforms.${link.platform}.${k} 없음 — products.json에 먼저 추가`);
      }
    }
    if (typeof link?.affiliate !== 'boolean') bad.push(`${name}.affiliate: true/false여야 함`);
    if (!URL.canParse(link?.url)) {
      bad.push(`${name}.url 오류: ${link?.url}`);
      return;
    }
    const url = new URL(link.url);
    if (url.protocol !== 'https:') bad.push(`${name}.url: https가 아님`);
    if (!rules.hosts.includes(url.hostname)) bad.push(`${name}.url 허용 밖 호스트: ${url.hostname}`);
  });

  if (p.top !== undefined && p.top !== null) {
    const same = data.products.find((x) => x.top === p.top);
    if (![1, 2, 3].includes(p.top)) bad.push(`top: 1~3이어야 함 (${p.top})`);
    else if (same) bad.push(`top ${p.top}은(는) ${same.number}번이 쓰는 중`);
  }

  if (p.sns !== undefined) {
    if (p.sns?.title !== undefined && !isText(p.sns.title)) bad.push('sns.title: 비어 있지 않은 문자열이어야 함');
    for (const k of ['titleAlt', 'hashtags']) if (p.sns?.[k] !== undefined && !isTexts(p.sns[k])) bad.push(`sns.${k}: 비어 있지 않은 문자열 배열이어야 함`);
  }

  const flat = (v) => (Array.isArray(v) ? v : [v]).filter(isText);
  const shown = [
    p.name, p.point, p.passNote, p.why, p.compare?.before, p.compare?.after,
    ...flat(p.specs), ...flat(p.fit), ...flat(p.buyCheck),
    p.sns?.title, ...flat(p.sns?.titleAlt), ...flat(p.sns?.hashtags),
  ].filter(isText);
  const all = [...shown, ...Object.values(p.summary || {}).flat()].join('\n');
  bad.push(...rules.phrases.filter((w) => all.includes(w)).map((w) => `금지어 "${w}"`));
  bad.push(...shown.filter((t) => t.includes(UNKNOWN)).map((t) => `화면 문구에 ${UNKNOWN}: ${t}`));
  const whole = JSON.stringify(p).toLowerCase();
  bad.push(...rules.strings.filter((w) => whole.includes(w.toLowerCase())).map((w) => `금지 문자열 "${w}"`));
  return bad;
}

// 게이트 15번과 같은 범위의 현재 전송량
function payload() {
  const files = ['index.html', 'assets/css/style.css', 'assets/js/app.js', PRODUCTS,
    ...['assets/img', 'assets/fonts'].flatMap((dir) => fs.readdirSync(at(dir)).map((f) => `${dir}/${f}`))];
  return files.reduce((sum, f) => sum + fs.statSync(at(f)).size, 0);
}

function checkImage(file, addsToRepo, product) {
  const bad = [];
  const bytes = fs.readFileSync(file);
  if (bytes.length > MAX_IMAGE) bad.push(`이미지 용량 초과: ${kb(bytes.length)} (200KB 이하)`);
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') bad.push('이미지가 WebP 형식이 아님');
  const total = payload() + (addsToRepo ? bytes.length : 0) + Buffer.byteLength(JSON.stringify(product, null, 2));
  if (total > MAX_TOTAL) bad.push(`사이트 전송량 초과: 등록하면 약 ${kb(total)} (400KB 이하)`);
  return bad;
}

run(() => {
  const args = parseArgs(process.argv.slice(2), { values: ['draft', 'image'], flags: ['dry-run', 'no-gate'] });
  if (!args.draft || args._.length) {
    throw new Error('사용법: node scripts/register-product.mjs --draft drafts/WB04.json [--image <파일>] [--dry-run] [--no-gate]');
  }
  const dry = args['dry-run'] === true;

  const data = readJson(PRODUCTS);
  const seq = readJson(NUMBER_SEQ);
  const uploads = readJson(UPLOADS);
  const number = nextNumber(data.products, seq);

  let draft;
  try {
    draft = JSON.parse(fs.readFileSync(path.resolve(args.draft), 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error(`초안을 읽지 못했습니다: ${e.message}`);
  }
  if (draft === null || typeof draft !== 'object' || Array.isArray(draft)) throw new Error('초안은 상품 객체 하나여야 합니다');

  // _로 시작하는 필드는 작성자 메모라 저장하지 않는다
  const fields = Object.fromEntries(Object.entries(draft).filter(([k]) => !k.startsWith('_') && k !== 'id' && k !== 'number'));
  const product = { id: number, number, ...fields };
  if (product.added === undefined) product.added = today();
  if (product.top === null) delete product.top;

  const bad = [];
  const notes = [];
  for (const k of ['id', 'number']) {
    if (draft[k] !== undefined && draft[k] !== number) bad.push(`초안의 ${k} "${draft[k]}" ≠ 배정 번호 "${number}"`);
  }
  bad.push(...validate(product, data));

  const image = `assets/img/product-${number}.webp`;
  if (isText(product.image) && product.image !== image) bad.push(`image는 "${image}"이어야 함 (${product.image})`);
  const source = args.image ? path.resolve(args.image) : at(image);
  const copies = path.relative(source, at(image)) !== '';
  if (fs.existsSync(source) && fs.statSync(source).isFile()) {
    bad.push(...checkImage(source, copies, product));
    if (copies && fs.existsSync(at(image))) bad.push(`${image}이(가) 이미 있음 — 내용을 확인하고 옮긴 뒤 다시 실행`);
  } else if (args.image || !dry) {
    bad.push(`이미지 파일 없음: ${args.image || image}`);
  } else {
    notes.push(`이미지 준비 전: 실제 등록에는 --image 또는 ${image} 파일이 필요합니다`);
  }

  if (draft._example === true) {
    if (dry) notes.push('예시 초안: --dry-run 전용이라 실제 등록은 거부됩니다');
    else bad.push('예시 초안(_example)은 등록할 수 없음');
  }

  console.log(`다음 번호 ${number} · ${product.name ?? '(상품명 없음)'} · ${bad.length ? '실패' : '통과'}`);
  bad.forEach((b) => console.log(`  ✗ ${b}`));
  notes.forEach((n) => console.log(`  ! ${n}`));
  if (bad.length) {
    console.log('저장하지 않았습니다.');
    process.exitCode = 1;
    return;
  }
  if (dry) return;

  // 저장 — 중간에 실패하면 세 파일을 모두 원래대로 돌린다
  const targets = [PRODUCTS, NUMBER_SEQ, UPLOADS];
  const before = targets.map((rel) => fs.readFileSync(at(rel)));
  targets.forEach((rel, i) => fs.writeFileSync(at(rel + '.bak'), before[i]));
  try {
    if (copies) fs.copyFileSync(source, at(image), fs.constants.COPYFILE_EXCL);
    writeJson(NUMBER_SEQ, { ...seq, lastIssued: number });
    uploads.products[number] = emptyUploads();
    uploads.updated = today();
    writeJson(UPLOADS, uploads);
    data.products.push(product);
    data.updated = today();
    writeJson(PRODUCTS, data);
  } catch (e) {
    targets.forEach((rel, i) => fs.writeFileSync(at(rel), before[i]));
    throw new Error(`저장 실패, 데이터 파일은 원래대로 돌렸습니다: ${e.message}`);
  }
  console.log(`저장 완료: ${targets.join(', ')}${copies ? `, ${image}` : ''}`);

  if (!args['no-gate']) {
    console.log('\n게이트 실행');
    const gate = spawnSync(process.execPath, [at('scripts/gate.mjs')], { cwd: ROOT, stdio: 'inherit' });
    if (gate.status !== 0) {
      console.log(`\n게이트 실패 — 배포하지 마세요. 등록을 되돌리려면 저장소 폴더에서 다음을 실행합니다(${number}번을 아직 안내하지 않았을 때만):`);
      targets.forEach((rel) => console.log(`  cp ${rel}.bak ${rel}`));
      if (copies) console.log(`  rm ${image}`);
      process.exitCode = 1;
      return;
    }
  }

  console.log(`\n${number}번 등록 완료. 다음 단계:`);
  console.log(`  1. node scripts/sns-kit.mjs ${number}`);
  console.log('  2. 4채널 업로드 (out/sns 문구 사용)');
  console.log(`  3. node scripts/mark-upload.mjs ${number} <youtube|tiktok|instagram|threads> <url>`);
  console.log('  4. git commit · push');
  console.log('  5. node scripts/deploy-check.mjs');
});
