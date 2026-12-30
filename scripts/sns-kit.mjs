// SNS 업로드 문구 생성 — out/sns/{번호}/ 에 채널별 파일 7개를 만든다
// 실행: node scripts/sns-kit.mjs 03   (--all: 전체 상품, --out <폴더>: 기본 out 대신 쓸 폴더)
import fs from 'node:fs';
import path from 'node:path';
import {
  at, PRODUCTS, UPLOADS, CHANNELS, CHANNEL_LABELS, isText, comma, nowKst, readJson, toJson, toNumber, emptyUploads, parseArgs, run,
} from './lib/common.mjs';

const AD = '[광고]';
const DEFAULT_TAGS = ['#돈값하네', '#꿀템', '#가성비템'];
// 제휴 프로그램별 고지 원문 — 글자를 바꾸지 않는다
const DISCLOSURES = {
  '네이버 쇼핑 커넥트': '이 포스팅은 네이버 쇼핑 커넥트 활동의 일환으로, 판매 발생 시 수수료를 제공받습니다.',
  '쿠팡 파트너스': '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
  'Temu 어필리에이트': '이 포스팅은 테무 어필리에이트 활동의 일환으로, 링크를 통한 구매 시 수수료를 제공받습니다.',
};
const LIMITS = { youtubeTitle: 100, threads: 500 };

const won = (n) => comma(n) + '원';
const block = (text) => '```text\n' + text + '\n```';
const lines = (...items) => items.filter((v) => v !== null && v !== undefined).join('\n');
const cell = (v) => (v ? String(v).replace(/\|/g, '\\|') : '-');

function disclosureOf(p, platforms) {
  const texts = p.links.map((link) => {
    const program = platforms[link.platform]?.program;
    if (!DISCLOSURES[program]) throw new Error(`${p.number}번: ${link.platform}(${program ?? '프로그램 없음'})의 고지 원문이 없습니다`);
    return DISCLOSURES[program];
  });
  return [...new Set(texts)].join(' ');
}

function build(p, data, status) {
  const nn = p.number;
  const keyword = `${nn}번`;
  const url = p.links[0].url;
  const deepLink = `${data.site.url}?id=${nn}`;
  const notice = disclosureOf(p, data.platforms);
  const headline = isText(p.sns?.title) ? p.sns.title : `${p.point} — ${p.name}`;
  const title = `${AD} ${headline}`;
  const alts = (p.sns?.titleAlt?.length ? p.sns.titleAlt : [`${p.name} — ${p.point}`, `${p.point} (${won(p.price.now)})`])
    .filter((t) => t !== headline).slice(0, 2).map((t) => `${AD} ${t}`);
  const tags = (p.sns?.hashtags?.length ? p.sns.hashtags : DEFAULT_TAGS).join(' ');

  const { now, list, discount } = p.price;
  const basis = [list ? `정가 ${won(list)}` : '', discount ? `${discount}% 할인` : ''].filter(Boolean).join(' → ');
  const price = `· 가격: ${won(now)}${basis ? ` (${basis})` : ''}`;
  const priceNote = isText(p.price?.note) ? `· 가격 기준: ${p.price.note}` : null;
  const specs = `· ${p.specs.join(' · ')}`;
  const review = Number.isFinite(p.review?.count)
    ? `· 리뷰 ${comma(p.review.count)}건${Number.isFinite(p.review.rating) ? ` · 평점 ${p.review.rating}` : ''}`
      + (isText(p.review.checked) ? ` (${p.review.checked} 확인)` : '')
    : null;

  const guide = `🔎 번호 안내 → 프로필 링크에서 ${keyword} 검색하면 바로 나옵니다`;
  const fixed = lines(notice, guide, `제품 링크 → ${url}`, `픽스허브 → ${deepLink}`);
  const description = lines(
    notice, '', p.name, price, priceNote, specs, review, `⛔ 이런 분은 패스: ${p.passNote}`, '',
    `👉 제품 보기: ${url}`, `👉 번호 안내: 프로필 링크에서 ${keyword} 검색 → ${deepLink}`, '', tags);
  const threads = lines(title, '', notice, url);
  const reply = lines(`픽스허브 → ${deepLink}`, guide);

  const warnings = [];
  for (const t of [title, ...alts]) if ([...t].length > LIMITS.youtubeTitle) warnings.push(`유튜브 제목 ${LIMITS.youtubeTitle}자 초과(${[...t].length}자): ${t}`);
  if ([...threads].length > LIMITS.threads) warnings.push(`스레드 본문 ${LIMITS.threads}자 초과(${[...threads].length}자)`);
  if (p.links.some((l) => l.affiliate !== true)) warnings.push('제휴 링크 발급 전(affiliate: false) — 링크를 발급받아 products.json을 고치고 키트를 다시 만든 뒤 업로드');

  const row = (c) => {
    const s = status[c];
    return `| ${CHANNEL_LABELS[c]} | ${s.status} | ${cell(s.url)} | ${cell(s.uploaded_at)} |`;
  };
  const head = (name) => `# ${name} — ${keyword} ${p.name}`;
  const pinned = ['## 고정댓글', '', block(fixed)];

  const files = {
    'youtube.md': lines(
      head('유튜브'), '', '## 제목', '', block(title), '', '## 대안 제목', '', block(alts.join('\n')), '',
      '## 설명란', '', block(description), '', ...pinned),
    'tiktok.md': lines(head('틱톡'), '', '## 캡션', '', block(lines(title, notice, `👉 ${url}`, tags)), '', ...pinned),
    'instagram.md': lines(
      head('인스타그램'), '', '## 캡션', '',
      block(lines(AD, headline, '', price, priceNote, specs, review, '', notice, '',
        `프로필 링크 또는 고정댓글 확인 👉 ${url}`, `또는 프로필 링크에서 ${keyword} 검색`, '', tags)), '', ...pinned),
    'threads.md': lines(head('스레드'), '', '## 본문', '', block(threads), '', '## 답글(고정)', '', block(reply)),
    'fixed_comment.txt': fixed,
    'upload_checklist.md': lines(
      head('업로드 체크리스트'), '',
      ...(warnings.length ? ['## 먼저 해결', '', ...warnings.map((w) => `- [ ] ${w}`), ''] : []),
      '## 확인', '',
      `- [ ] 유튜브·틱톡 제목 맨 앞 \`${AD}\``,
      `- [ ] 인스타그램·스레드 캡션 첫 줄 \`${AD}\``,
      `- [ ] 설명란 첫 줄 고지 원문: \`${notice}\``,
      '- [ ] 고정댓글 최상단 고지 + 번호 안내 + 링크 2종',
      '- [ ] 영상 안 고지·저작권 문구 0건',
      `- [ ] 제품 링크 \`${url}\` · 딥링크 \`${deepLink}\` 일치`,
      `- [ ] 영상 엔딩 자막 \`프로필 링크에서 / ${keyword} 검색!\``,
      '- [ ] 쇼핑커넥트·파트너스 제한 채널 아님',
      `- [ ] 업로드 후 기록: \`node scripts/mark-upload.mjs ${nn} <channel> <url>\` (${CHANNELS.join(' · ')})`,
      '', '## 업로드 상태', '', '| 채널 | 상태 | URL | 일시 |', '|---|---|---|---|', ...CHANNELS.map(row)),
  };
  files['meta.json'] = toJson({
    number: nn, name: p.name, generatedAt: nowKst(), files: [...Object.keys(files), 'meta.json'],
    searchKeyword: keyword, deepLink, links: p.links.map(({ platform, url: u, affiliate }) => ({ platform, url: u, affiliate })),
    channels: CHANNELS.map((c) => ({ channel: c, ...status[c] })),
  }).trimEnd();
  return { files, warnings };
}

run(() => {
  const args = parseArgs(process.argv.slice(2), { values: ['out'], flags: ['all'] });
  if (Boolean(args.all) === Boolean(args._.length) || args._.length > 1) {
    throw new Error('사용법: node scripts/sns-kit.mjs <번호 | --all> [--out <폴더>]');
  }
  const data = readJson(PRODUCTS);
  const uploads = readJson(UPLOADS);
  const targets = args.all ? data.products : data.products.filter((p) => p.number === toNumber(args._[0]));
  if (!targets.length) throw new Error(`없는 번호: ${args._[0]}`);

  // 모두 만든 뒤에 쓴다 — 한 상품이라도 실패하면 아무것도 쓰지 않는다
  const kits = targets.map((p) => [p, build(p, data, { ...emptyUploads(), ...uploads.products[p.number] })]);
  const base = args.out ? path.resolve(args.out) : at('out');
  for (const [p, { files, warnings }] of kits) {
    const dir = path.join(base, 'sns', p.number);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text + '\n');
    console.log(`${p.number}번 SNS 키트 ${Object.keys(files).length}개 → ${dir}`);
    warnings.forEach((w) => console.log(`  ! ${w}`));
  }
});
