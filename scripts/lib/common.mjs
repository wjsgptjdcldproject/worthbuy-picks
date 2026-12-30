// 번호 연동 파이프라인 공통 도구 — register-product · sns-kit · mark-upload · deploy-check가 함께 쓴다
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const at = (rel) => path.join(ROOT, rel);
export const PRODUCTS = 'data/products.json';
export const NUMBER_SEQ = 'data/number_seq.json';
export const UPLOADS = 'data/uploads.json';

export const CHANNELS = ['youtube', 'tiktok', 'instagram', 'threads'];
export const CHANNEL_LABELS = { youtube: '유튜브', tiktok: '틱톡', instagram: '인스타그램', threads: '스레드' };

export const isText = (v) => typeof v === 'string' && v.trim() !== '';
export const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// 한국 시각(UTC+9)
const kst = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString();
export const today = () => kst().slice(0, 10);
export const nowKst = () => kst().slice(0, 19) + '+09:00';

export function readJson(rel) {
  if (!fs.existsSync(at(rel))) throw new Error(`${rel} 파일이 없습니다`);
  try {
    return JSON.parse(fs.readFileSync(at(rel), 'utf8'));
  } catch (e) {
    throw new Error(`${rel} 파싱 실패: ${e.message}`);
  }
}

export const toJson = (value) => JSON.stringify(value, null, 2) + '\n';
export const writeJson = (rel, value) => fs.writeFileSync(at(rel), toJson(value));

// 3 · 03 · 03번 · WB03 → 03
export function toNumber(raw) {
  const m = /^(?:wb|#)?0*(\d{1,2})번?$/i.exec(String(raw ?? '').trim());
  return m ? m[1].padStart(2, '0') : null;
}

export const emptyUploads = () => Object.fromEntries(
  CHANNELS.map((c) => [c, { status: 'not_uploaded', url: null, uploaded_at: null }]));

// 값이 필요한 옵션과 켜고 끄는 옵션을 나눠 읽는다. 모르는 옵션은 오타로 보고 멈춘다
export function parseArgs(argv, { values = [], flags = [] }) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      out._.push(arg);
    } else if (flags.includes(arg.slice(2))) {
      out[arg.slice(2)] = true;
    } else if (values.includes(arg.slice(2))) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} 뒤에 값이 필요합니다`);
      out[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error(`모르는 옵션: ${arg}`);
    }
  }
  return out;
}

// 규칙을 두 곳에 적지 않도록 gate.mjs의 상수를 그대로 읽는다
export function gateRules() {
  const source = fs.readFileSync(at('scripts/gate.mjs'), 'utf8');
  const pick = (name) => {
    const m = new RegExp(`^const ${name} = (\\[[\\s\\S]*?);\\r?$`, 'm').exec(source);
    const value = m ? new Function(`return ${m[1]}`)() : null;
    if (!Array.isArray(value) || value.length === 0) throw new Error(`gate.mjs에서 ${name}을(를) 읽지 못했습니다`);
    return value;
  };
  return {
    hosts: pick('HOSTS'),
    platforms: pick('PLATFORMS'),
    phrases: pick('BANNED_PHRASES'),
    // 상품 데이터 파일 전체에 있으면 안 되는 문자열
    strings: [...pick('BANNED_STRINGS'), ...pick('V3_LEFTOVERS')],
  };
}

export function run(main) {
  Promise.resolve().then(main).catch((e) => {
    console.error('오류: ' + e.message);
    process.exitCode = 1;
  });
}
