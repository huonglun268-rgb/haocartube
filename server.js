const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { Readable } = require('stream');
const ytSearch = require('yt-search');
const { Innertube, UniversalCache } = require('youtubei.js');

const app = express();
const PORT = process.env.PORT || 7860; // 7860 is default for HuggingFace Spaces; Render injects PORT automatically

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// Optional YouTube cookies from environment (helps on datacenter IPs like Render/HF)
let cookiesFilePath = null;
function initCookiesFile() {
  const raw = process.env.YOUTUBE_COOKIES;
  const b64 = process.env.YOUTUBE_COOKIES_B64;
  const content = b64 ? Buffer.from(b64, 'base64').toString('utf8') : raw;
  if (content && content.trim().length > 0) {
    cookiesFilePath = path.join(os.tmpdir(), 'yt_cookies.txt');
    fs.writeFileSync(cookiesFilePath, content, 'utf8');
    console.log('[Init] Loaded YouTube cookies from environment.');
  }
}
initCookiesFile();

// Check if yt-dlp binary or python -m yt_dlp is available
let ytDlpCmd = null; // { bin: string, prefixArgs: string[] }
function detectYtDlp() {
  return new Promise((resolve) => {
    const candidates = process.platform === 'win32'
      ? [
          { bin: 'yt-dlp.exe', prefixArgs: [] },
          { bin: 'yt-dlp', prefixArgs: [] },
          { bin: 'python', prefixArgs: ['-m', 'yt_dlp'] },
          { bin: 'py', prefixArgs: ['-m', 'yt_dlp'] }
        ]
      : [
          { bin: '/usr/local/bin/yt-dlp', prefixArgs: [] },
          { bin: 'yt-dlp', prefixArgs: [] },
          { bin: 'python3', prefixArgs: ['-m', 'yt_dlp'] }
        ];
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidates.length) return resolve(null);
      const cand = candidates[idx++];
      execFile(cand.bin, [...cand.prefixArgs, '--version'], { timeout: 6000 }, (err, stdout) => {
        if (!err && stdout && stdout.trim()) {
          console.log(`[Init] Found yt-dlp (${cand.bin} ${cand.prefixArgs.join(' ')}) version ${stdout.trim()}`);
          return resolve(cand);
        }
        tryNext();
      });
    };
    tryNext();
  });
}

// Lazy Innertube singleton
let ytClientPromise = null;
async function getInnertube() {
  if (!ytClientPromise) {
    ytClientPromise = Innertube.create({
      lang: 'vi',
      location: 'VN',
      cache: new UniversalCache(false),
      generate_session_locally: true
    }).catch((err) => {
      ytClientPromise = null;
      throw err;
    });
  }
  return ytClientPromise;
}

// In-memory LRU stream URL cache (TTL 45 minutes) + in-flight deduplication
const STREAM_CACHE_TTL = 45 * 60 * 1000;
const streamCache = new Map();
const inflightResolves = new Map();

function getCachedStream(cacheKey) {
  const entry = streamCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.ts > STREAM_CACHE_TTL) {
    streamCache.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedStream(cacheKey, data) {
  if (streamCache.size > 200) {
    const oldestKey = streamCache.keys().next().value;
    streamCache.delete(oldestKey);
  }
  streamCache.set(cacheKey, { ...data, ts: Date.now() });
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
}

// Resolve direct playable MP4 (video+audio) or M4A (audio-only) stream via yt-dlp
function resolveWithYtDlp(videoId, mode = 'video') {
  return new Promise((resolve, reject) => {
    if (!ytDlpCmd) return reject(new Error('yt-dlp not installed'));
    const formatSelector = mode === 'audio'
      ? '140/bestaudio[ext=m4a]/bestaudio'
      : '18/best[ext=mp4][vcodec!=none][acodec!=none][height<=720]/best[vcodec!=none][acodec!=none]';

    const args = [
      ...ytDlpCmd.prefixArgs,
      '--no-warnings',
      '--no-playlist',
      '--js-runtimes', 'node',
      '--remote-components', 'ejs:github',
      '--extractor-args', 'youtube:skip=hls,dash,translated_subs',
      '-g',
      '-f', formatSelector
    ];
    if (cookiesFilePath) {
      args.push('--cookies', cookiesFilePath);
    }
    args.push(`https://www.youtube.com/watch?v=${videoId}`);

    execFile(ytDlpCmd.bin, args, { timeout: 25000 }, (err, stdout, stderr) => {
      if (err) {
        return reject(new Error(stderr ? stderr.trim().slice(0, 240) : err.message));
      }
      const urls = stdout.trim().split(/\r?\n/).filter(Boolean);
      if (!urls.length) return reject(new Error('yt-dlp returned empty URL'));
      const url = urls[0];
      resolve({
        url,
        mimeType: mode === 'audio'
          ? 'audio/mp4'
          : (url.includes('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4'),
        isHls: url.includes('.m3u8'),
        source: `yt-dlp-${mode}`
      });
    });
  });
}

// Resolve direct playable MP4 (video+audio) stream via youtubei.js
async function resolveWithInnertube(videoId) {
  const yt = await getInnertube();
  const clients = ['ANDROID', 'IOS', 'WEB'];
  let lastErr = null;

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(videoId, client);
      const streamingData = info?.streaming_data;
      if (!streamingData) continue;

      // Prefer combined (muxed) MP4 formats so iOS WKWebView <video> plays audio + video natively
      const formats = streamingData.formats || [];
      const mp4Formats = formats
        .filter((f) => f.has_video && f.has_audio && (f.mime_type || '').includes('mp4'))
        .sort((a, b) => (b.height || 0) - (a.height || 0));

      const picked = mp4Formats.find((f) => (f.height || 0) <= 720) || mp4Formats[0];
      if (picked) {
        const url = picked.decipher(yt.session.player);
        if (url) {
          return {
            url,
            mimeType: 'video/mp4',
            title: info.basic_info?.title || '',
            author: info.basic_info?.author || '',
            duration: info.basic_info?.duration || 0,
            source: `innertube-${client}`
          };
        }
      }

      // Fallback: HLS manifest (iOS Safari/WKWebView supports HLS natively!)
      if (streamingData.hls_manifest_url) {
        return {
          url: streamingData.hls_manifest_url,
          mimeType: 'application/vnd.apple.mpegurl',
          isHls: true,
          title: info.basic_info?.title || '',
          author: info.basic_info?.author || '',
          duration: info.basic_info?.duration || 0,
          source: `innertube-hls-${client}`
        };
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Could not resolve stream with Innertube');
}

async function resolveStream(videoId, mode = 'video', forceRefresh = false) {
  const cacheKey = `${mode}:${videoId}`;
  if (!forceRefresh) {
    const cached = getCachedStream(cacheKey);
    if (cached) return cached;
    if (inflightResolves.has(cacheKey)) {
      return inflightResolves.get(cacheKey);
    }
  }

  const promise = (async () => {
    let result = null;
    const errors = [];

    if (ytDlpCmd) {
      try {
        result = await resolveWithYtDlp(videoId, mode);
      } catch (e) {
        errors.push(`yt-dlp: ${e.message}`);
      }
    }

    if (!result && mode === 'video') {
      try {
        result = await resolveWithInnertube(videoId);
      } catch (e) {
        errors.push(`innertube: ${e.message}`);
      }
    }

    if (!result) {
      throw new Error(`Không lấy được luồng ${mode} (${errors.join(' | ')})`);
    }

    setCachedStream(cacheKey, result);
    return result;
  })();

  inflightResolves.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inflightResolves.delete(cacheKey);
  }
}

// --- API ROUTES ---

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    ytDlp: Boolean(ytDlpCmd),
    cookies: Boolean(cookiesFilePath),
    uptime: Math.floor(process.uptime())
  });
});

// Helper: fetch Vietnamese YouTube autocomplete suggestions
async function getYouTubeSuggestions(q) {
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&gl=VN&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(3500)
    });
    const data = await r.json();
    return Array.isArray(data?.[1]) ? data[1] : [];
  } catch {
    return [];
  }
}

// Fast Vietnamese YouTube autocomplete suggestions
app.get('/api/suggest', async (req, res) => {
  const q = (req.query.q || '').toString().trim();
  if (!q) return res.json({ suggestions: [] });
  const suggestions = (await getYouTubeSuggestions(q)).slice(0, 8);
  res.json({ suggestions });
});

function estimateAgeHours(agoStr) {
  if (!agoStr || typeof agoStr !== 'string') return 999999;
  const s = agoStr.toLowerCase();
  const m = s.match(/(\d+)\s*(min|minute|phút|h|hr|hour|giờ|d|day|ngày|w|wk|week|tuần|mo|month|tháng|y|yr|year|năm)/);
  if (!m) return 999999;
  const num = parseInt(m[1], 10) || 1;
  const unit = m[2];
  if (unit.startsWith('min') || unit === 'phút') return Math.max(0.1, num / 60);
  if (unit === 'h' || unit.startsWith('hr') || unit.startsWith('hour') || unit === 'giờ') return num;
  if (unit === 'd' || unit.startsWith('day') || unit === 'ngày') return num * 24;
  if (unit === 'w' || unit.startsWith('wk') || unit.startsWith('week') || unit === 'tuần') return num * 24 * 7;
  if (unit.startsWith('mo') || unit === 'tháng') return num * 24 * 30;
  if (unit.startsWith('y') || unit === 'năm') return num * 24 * 365;
  return 999999;
}

function mapYtSearchVideo(v) {
  return {
    id: v.videoId,
    title: v.title,
    author: v.author?.name || '',
    duration: v.timestamp || '',
    seconds: v.seconds || 0,
    views: v.views || 0,
    ago: v.ago || '',
    ageHours: estimateAgeHours(v.ago),
    thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`
  };
}

function sortVideos(videos, sortMode) {
  const list = [...videos];
  if (sortMode === 'latest') {
    list.sort((a, b) => a.ageHours - b.ageHours || b.views - a.views);
  } else if (sortMode === 'trending') {
    // Favor recent videos with high view velocity (views / (ageHours + 24))
    list.sort((a, b) => {
      const scoreA = (a.views || 1) / Math.pow(Math.min(a.ageHours, 8760) + 18, 1.15);
      const scoreB = (b.views || 1) / Math.pow(Math.min(b.ageHours, 8760) + 18, 1.15);
      return scoreB - scoreA;
    });
  }
  return list;
}

// Trending Vietnam endpoint (fresh music & hot videos in Vietnam right now)
app.get('/api/trending', async (req, res) => {
  const year = new Date().getFullYear();
  const queries = [
    `nhạc trẻ hot tiktok ${year} mới nhất`,
    `mv ca nhạc việt nam mới nhất ${year}`,
    `nhạc remix thịnh hành việt nam ${year}`,
    `thịnh hành youtube việt nam hôm nay`
  ];
  try {
    const results = await Promise.allSettled(queries.map((term) => ytSearch(term)));
    const seen = new Set();
    const videos = [];
    for (const r of results) {
      if (r.status !== 'fulfilled' || !r.value?.videos) continue;
      for (const v of r.value.videos) {
        if (!v?.videoId || seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        videos.push(mapYtSearchVideo(v));
      }
    }
    const sorted = sortVideos(videos, 'trending').slice(0, 48);
    res.json({ query: 'Thịnh hành Việt Nam', hasMore: false, videos: sorted });
  } catch (err) {
    res.status(500).json({ error: 'Lỗi tải danh sách thịnh hành' });
  }
});

// Fast YouTube search with multi-query expansion, trending/latest sort & pagination
app.get('/api/search', async (req, res) => {
  const q = (req.query.q || '').toString().trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const sort = (req.query.sort || 'relevance').toString().trim();
  if (!q) return res.status(400).json({ error: 'Thiếu từ khóa tìm kiếm' });

  try {
    const year = new Date().getFullYear();
    const suggestions = await getYouTubeSuggestions(q);
    const extraTerms = suggestions
      .filter((s) => s.toLowerCase() !== q.toLowerCase())
      .slice(0, 8);

    const fallbackSuffixes = [`mới nhất ${year}`, 'trending', 'remix', 'live', 'official', 'hay nhất'];
    for (const suf of fallbackSuffixes) {
      if (extraTerms.length >= 8) break;
      const cand = `${q} ${suf}`;
      if (!extraTerms.some((t) => t.toLowerCase() === cand.toLowerCase())) {
        extraTerms.push(cand);
      }
    }

    let queriesToRun = [];
    if (page === 1) {
      if (sort === 'latest' || sort === 'trending') {
        queriesToRun = [`${q} mới nhất ${year}`, q, extraTerms[0]].filter(Boolean);
      } else {
        queriesToRun = [q, ...extraTerms.slice(0, 2)];
      }
    } else {
      const start = 2 + (page - 2) * 2;
      queriesToRun = extraTerms.slice(start, start + 2);
      if (!queriesToRun.length) {
        return res.json({ query: q, page, hasMore: false, videos: [] });
      }
    }

    const results = await Promise.allSettled(queriesToRun.map((term) => ytSearch(term)));
    const seen = new Set();
    let videos = [];

    for (const r of results) {
      if (r.status !== 'fulfilled' || !r.value?.videos) continue;
      for (const v of r.value.videos) {
        if (!v?.videoId || seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        videos.push(mapYtSearchVideo(v));
      }
    }

    if (sort === 'latest' || sort === 'trending') {
      videos = sortVideos(videos, sort);
    }

    const hasMore = page < 4 && (2 + (page - 1) * 2) < extraTerms.length;
    res.json({ query: q, page, sort, hasMore, videos });
  } catch (err) {
    console.error('[Search Error]', err.message);
    res.status(500).json({ error: 'Lỗi tìm kiếm YouTube, vui lòng thử lại.' });
  }
});

// Related / Up-next videos for Auto-Next (fast via yt-search, zero Innertube 400 errors)
app.get('/api/related', async (req, res) => {
  const id = (req.query.id || '').toString().trim();
  const titleHint = (req.query.title || '').toString().trim();

  if (!isValidVideoId(id)) {
    return res.status(400).json({ error: 'videoId không hợp lệ' });
  }

  try {
    let queryTerm = titleHint;
    if (!queryTerm) {
      const meta = await ytSearch({ videoId: id });
      queryTerm = meta?.title || meta?.author?.name || '';
    }
    if (queryTerm) {
      const cleanTerm = queryTerm.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').trim().slice(0, 60);
      const result = await ytSearch(cleanTerm);
      const videos = (result.videos || [])
        .filter((v) => v.videoId !== id)
        .slice(0, 14)
        .map(mapYtSearchVideo);
      return res.json({ videos });
    }
  } catch (_) {}

  res.json({ videos: [] });
});

// Pre-warm stream cache (called in background for next track)
app.get('/api/prefetch/:videoId', async (req, res) => {
  const { videoId } = req.params;
  const mode = req.query.mode === 'audio' ? 'audio' : 'video';
  if (!isValidVideoId(videoId)) return res.status(400).json({ ok: false });
  try {
    await resolveStream(videoId, mode);
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

async function handleProxyStream(req, res, mode) {
  const { videoId } = req.params;
  if (!isValidVideoId(videoId)) {
    return res.status(400).send('Invalid video ID');
  }

  try {
    let streamInfo = await resolveStream(videoId, mode);

    // If upstream returned HLS manifest, proxy as HLS
    if (streamInfo.isHls) {
      const hlsResp = await fetch(streamInfo.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }
      });
      if (!hlsResp.ok) {
        streamInfo = await resolveStream(videoId, mode, true);
      } else {
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-cache');
        const text = await hlsResp.text();
        return res.send(text);
      }
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    const reqHeaders = {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
    };
    if (req.headers.range) {
      reqHeaders.Range = req.headers.range;
    }

    let upstream;
    try {
      upstream = await fetch(streamInfo.url, { headers: reqHeaders, signal: controller.signal });
    } catch (fetchErr) {
      if (controller.signal.aborted) return;
      // Retry once with refreshed URL on transient network error
      streamInfo = await resolveStream(videoId, mode, true);
      upstream = await fetch(streamInfo.url, { headers: reqHeaders, signal: controller.signal });
    }

    // If cached GoogleVideo URL expired (403/410), refresh once automatically
    if (upstream.status === 403 || upstream.status === 410) {
      streamInfo = await resolveStream(videoId, mode, true);
      upstream = await fetch(streamInfo.url, { headers: reqHeaders, signal: controller.signal });
    }

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(502).send(`Upstream stream error: ${upstream.status}`);
    }

    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || (mode === 'audio' ? 'audio/mp4' : 'video/mp4'));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (!upstream.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(upstream.body);
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    console.error(`[Stream Error ${mode}:${videoId}]`, err.message);
    if (!res.headersSent) {
      res.status(502).json({ error: err.message });
    }
  }
}

// Ad-free HTTP Range proxy stream for <video> tag (works on iOS WKWebView & APTV CarPlay)
app.get('/api/stream/:videoId', (req, res) => handleProxyStream(req, res, 'video'));

// Ad-free pure Audio-Only M4A stream (saves 4G data & ideal for iOS background playback with Maps)
app.get('/api/audio/:videoId', (req, res) => handleProxyStream(req, res, 'audio'));

// Bonus: M3U playlist endpoint for APTV native IPTV list
app.get('/playlist.m3u', async (req, res) => {
  const q = (req.query.q || 'nhạc remix không quảng cáo hay nhất').toString().trim();
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const baseUrl = `${proto}://${req.get('host')}`;

  try {
    const result = await ytSearch(q);
    const videos = (result.videos || []).slice(0, 20);
    const lines = ['#EXTM3U'];
    for (const v of videos) {
      const safeTitle = (v.title || 'Video').replace(/[\r\n,]/g, ' ');
      const logo = v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
      lines.push(`#EXTINF:-1 tvg-logo="${logo}" group-title="${q}",${safeTitle}`);
      lines.push(`${baseUrl}/api/stream/${v.videoId}`);
    }
    res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
    res.send(lines.join('\n'));
  } catch (err) {
    res.status(500).send('#EXTM3U\n');
  }
});

// Fallback to index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

(async () => {
  ytDlpCmd = await detectYtDlp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CarPlay YouTube Ad-Free server running at http://localhost:${PORT}`);
  });
})();
