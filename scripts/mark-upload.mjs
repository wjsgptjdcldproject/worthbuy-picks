// 채널별 업로드 기록 — data/uploads.json
// 실행: node scripts/mark-upload.mjs 03 youtube https://youtube.com/shorts/xxxx
//       node scripts/mark-upload.mjs 03 youtube --reset
import {
  PRODUCTS, UPLOADS, CHANNELS, CHANNEL_LABELS, today, nowKst, readJson, writeJson, toNumber, emptyUploads, parseArgs, run,
} from './lib/common.mjs';

const DOMAINS = {
  youtube: ['youtube.com', 'youtu.be'],
  tiktok: ['tiktok.com'],
  instagram: ['instagram.com'],
  threads: ['threads.net', 'threads.com'],
};

run(() => {
  const args = parseArgs(process.argv.slice(2), { flags: ['reset'] });
  const [rawNumber, channel, url, ...rest] = args._;
  if (!rawNumber || !channel || rest.length || Boolean(url) === Boolean(args.reset)) {
    throw new Error(`사용법: node scripts/mark-upload.mjs <번호> <${CHANNELS.join('|')}> <url | --reset>`);
  }

  const number = toNumber(rawNumber);
  if (!readJson(PRODUCTS).products.some((p) => p.number === number)) throw new Error(`없는 번호: ${rawNumber}`);
  if (!CHANNELS.includes(channel)) throw new Error(`없는 채널: ${channel} (${CHANNELS.join('·')})`);
  if (url) {
    const parsed = URL.canParse(url) ? new URL(url) : null;
    const match = parsed?.protocol === 'https:'
      && DOMAINS[channel].some((d) => parsed.hostname === d || parsed.hostname.endsWith('.' + d));
    if (!match) throw new Error(`${CHANNEL_LABELS[channel]} 주소가 아닙니다: ${url}`);
  }

  const uploads = readJson(UPLOADS);
  const entry = uploads.products[number] ?? emptyUploads();
  const next = args.reset ? emptyUploads()[channel] : { status: 'uploaded', url, uploaded_at: nowKst() };
  const label = `${number}번 ${CHANNEL_LABELS[channel]}`;
  if (args.reset && uploads.products[number] && entry[channel]?.status === 'not_uploaded') {
    console.log(`${label}: 이미 not_uploaded — 변경 없음`);
    return;
  }
  uploads.products[number] = { ...emptyUploads(), ...entry, [channel]: next };
  uploads.updated = today();
  writeJson(UPLOADS, uploads);
  console.log(`${label}: ${next.status}${next.url ? ` · ${next.url} · ${next.uploaded_at}` : ''}`);
});
