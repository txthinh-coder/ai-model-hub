// Tự động trích xuất nội dung khi người dùng dán link YouTube hoặc GitHub trong tin nhắn
import { readEnv } from './env.mjs';
import { clipText } from './attachments.mjs';
import { insertLog } from './db.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function extractYtId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0];
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2];
    return u.searchParams.get('v');
  } catch {
    return null;
  }
}

async function fetchYoutube(url) {
  const id = extractYtId(url);
  if (!id) return null;

  let title = '';
  let author = '';
  try {
    const oe = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`, {
      signal: AbortSignal.timeout(8000),
    });
    if (oe.ok) {
      const j = await oe.json();
      title = j.title || '';
      author = j.author_name || '';
    }
  } catch { /* ignore */ }

  let transcript = '';
  let lang = '';
  let description = '';
  try {
    const html = await fetch(`https://www.youtube.com/watch?v=${id}&hl=vi`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'vi,en;q=0.9' },
      signal: AbortSignal.timeout(12_000),
    }).then((r) => r.text());

    const dm = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    if (dm) {
      try { description = JSON.parse(`"${dm[1]}"`).trim(); } catch { /* ignore */ }
    }

    const m = html.match(/"captionTracks":(\[[\s\S]*?\])/);
    if (m) {
      const tracks = JSON.parse(m[1]);
      const picked =
        tracks.find((t) => t.languageCode === 'vi') ||
        tracks.find((t) => t.languageCode?.startsWith('en')) ||
        tracks[0];
      if (picked?.baseUrl) {
        lang = picked.languageCode || '';
        const jsonUrl = `${picked.baseUrl}&fmt=json3`;
        const capRes = await fetch(jsonUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
        if (capRes.ok) {
          const capText = await capRes.text();
          if (capText.trim().startsWith('{')) {
            const cap = JSON.parse(capText);
            transcript = (cap.events || [])
              .map((e) => (e.segs || []).map((s) => s.utf8 || '').join(''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
          }
        }
      }
    }
  } catch { /* ignore */ }

  // Nếu YouTube chặn tải phụ đề trực tiếp và có GEMINI_API_KEY → dùng Gemini đọc trực tiếp video
  let geminiSummary = '';
  if (!transcript) {
    const geminiKey = String(readEnv().GEMINI_API_KEY || '').trim();
    if (geminiKey) {
      for (const gModel of ['gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
        const t0 = performance.now();
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{
                  parts: [
                    { fileData: { fileUri: `https://www.youtube.com/watch?v=${id}` } },
                    { text: 'Hãy ghi lại lời thoại chính và tóm tắt chi tiết nội dung (cả âm thanh lẫn hình ảnh) của video YouTube này.' },
                  ],
                }],
              }),
              signal: AbortSignal.timeout(45_000),
            },
          );
          const lat = Math.round(performance.now() - t0);
          if (r.ok) {
            const j = await r.json();
            const out = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
            if (out) {
              geminiSummary = out;
              const u = j.usageMetadata || {};
              insertLog({
                provider: 'gemini', model: gModel, status: 'success', http_status: r.status,
                prompt_tokens: u.promptTokenCount || 0, completion_tokens: u.candidatesTokenCount || 0,
                tokens_estimated: u.promptTokenCount ? 0 : 1, latency_ms: lat,
                response_chars: out.length, prompt_preview: `[youtube] ${url}`,
              });
              console.log(`Link YouTube ${id} via ${gModel} OK | ${lat}ms (${out.length} chars)`);
              break;
            }
          }
        } catch { /* thử model tiếp */ }
      }
    }
  }

  const header = [
    `[Nội dung từ link YouTube: ${url}]`,
    title && `Tiêu đề: ${title}`,
    author && `Kênh: ${author}`,
    lang && `Ngôn ngữ phụ đề: ${lang}`,
    description && `Mô tả: ${description.slice(0, 1000)}`,
  ].filter(Boolean).join('\n');

  const body = transcript
    ? clipText(transcript).text
    : geminiSummary
      ? `[Nội dung video được đọc trực tiếp qua Gemini]\n${clipText(geminiSummary).text}`
      : '(Không lấy được phụ đề tự động — video có thể tắt phụ đề hoặc bị giới hạn truy cập.)';

  console.log(`Link YouTube ${id}: title="${title}" transcript=${transcript.length} gemini=${geminiSummary.length} chars`);
  return `${header}\n---\n${body}\n---`;
}

async function fetchGithub(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length < 2) return null;
  const [owner, repoRaw, mode, branch, ...rest] = parts;
  const repo = repoRaw.replace(/\.git$/, '');

  const env = readEnv();
  const headers = { 'User-Agent': 'ai-model-hub', Accept: 'application/vnd.github+json' };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;

  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers, signal: AbortSignal.timeout(10_000) });
  if (!repoRes.ok) {
    return `[Link GitHub: ${url}]\nKhông đọc được repository (HTTP ${repoRes.status}${repoRes.status === 404 ? ' — repo không tồn tại hoặc đang private' : ''}).`;
  }
  const info = await repoRes.json();
  const defBranch = branch || info.default_branch || 'main';

  const sections = [
    `[Nội dung từ GitHub: ${info.full_name} (${url})]`,
    info.description && `Mô tả: ${info.description}`,
    `Ngôn ngữ chính: ${info.language || 'N/A'} | Stars: ${info.stargazers_count} | Branch: ${defBranch}`,
  ].filter(Boolean);

  // Nếu dán link trực tiếp tới 1 file (/blob/<branch>/<path>)
  if (mode === 'blob' && rest.length) {
    const filePath = rest.join('/');
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defBranch}/${filePath}`;
    const rawRes = await fetch(rawUrl, { headers: { 'User-Agent': 'ai-model-hub' }, signal: AbortSignal.timeout(10_000) });
    if (rawRes.ok) {
      const content = clipText(await rawRes.text()).text;
      sections.push(`--- File: ${filePath} ---\n${content}\n---`);
      console.log(`Link GitHub file ${owner}/${repo}/${filePath}: ${content.length} chars`);
      return sections.join('\n');
    }
  }

  // Cây thư mục
  try {
    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(defBranch)}?recursive=1`, {
      headers, signal: AbortSignal.timeout(10_000),
    });
    if (treeRes.ok) {
      const tree = await treeRes.json();
      const paths = (tree.tree || []).filter((t) => t.type === 'blob').map((t) => t.path).slice(0, 120);
      if (paths.length) sections.push(`Cấu trúc tệp (${paths.length}${tree.truncated ? '+' : ''} tệp):\n${paths.join('\n')}`);
    }
  } catch { /* ignore */ }

  // README
  try {
    const rmRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
      headers: { ...headers, Accept: 'application/vnd.github.raw+json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (rmRes.ok) {
      const rm = clipText(await rmRes.text()).text.slice(0, 30_000);
      sections.push(`--- README ---\n${rm}\n---`);
    }
  } catch { /* ignore */ }

  // Đọc thêm package.json nếu có
  try {
    const pkgRes = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${defBranch}/package.json`, {
      headers: { 'User-Agent': 'ai-model-hub' }, signal: AbortSignal.timeout(6000),
    });
    if (pkgRes.ok) sections.push(`--- package.json ---\n${(await pkgRes.text()).slice(0, 8000)}\n---`);
  } catch { /* ignore */ }

  console.log(`Link GitHub repo ${owner}/${repo} OK`);
  return sections.join('\n\n');
}

export async function extractLinksContext(message) {
  const urls = [...new Set(String(message || '').match(/https?:\/\/[^\s<>"')]+/gi) || [])];
  if (!urls.length) return [];

  const blocks = [];
  let ytCount = 0;
  let ghCount = 0;

  for (const url of urls) {
    if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url) && ytCount < 2) {
      ytCount++;
      const b = await fetchYoutube(url);
      if (b) blocks.push(b);
    } else if (/^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i.test(url) && ghCount < 2) {
      ghCount++;
      const b = await fetchGithub(url);
      if (b) blocks.push(b);
    }
  }
  return blocks;
}
