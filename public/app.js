(() => {
  const PRESET_CATEGORIES = [
    { label: '🔥 Thịnh hành VN', query: '__TRENDING__' },
    { label: 'Nhạc Remix Ô Tô', query: 'nhạc remix hay nhất nghe trên ô tô' },
    { label: 'Bolero Trữ Tình', query: 'liên khúc bolero trữ tình hay nhất' },
    { label: 'Nhạc Trẻ Hot', query: 'nhạc trẻ mới nhất hiện nay' },
    { label: 'Lofi Chill Lái Xe', query: 'nhạc lofi chill lái xe đêm' },
    { label: 'VinaHouse Nonstop', query: 'nonstop vinahouse bass căng' },
    { label: 'Acoustic Mộc', query: 'nhạc acoustic việt nam hay nhất' },
    { label: 'Tin Tức VTV', query: 'thời sự vtv hôm nay mới nhất' }
  ];

  const STORAGE_FAVS = 'caryt_favorites_v1';
  const STORAGE_HIST = 'caryt_history_v1';
  const STORAGE_SEARCHES = 'caryt_recent_searches_v1';
  const STORAGE_SESSION = 'caryt_last_session_v1';

  const state = {
    view: 'browse',
    activeCategory: PRESET_CATEGORIES[0].query,
    activeCategoryLabel: '🔥 Thịnh hành Việt Nam',
    lastQuery: '__TRENDING__',
    sortMode: 'trending',
    searchPage: 1,
    hasMore: false,
    videos: [],
    queue: [],
    queueIndex: -1,
    currentVideo: null,
    autoNext: true,
    isPlaying: false,
    favorites: loadJson(STORAGE_FAVS, []),
    history: loadJson(STORAGE_HIST, []),
    recentSearches: loadJson(STORAGE_SEARCHES, []),
    suggestTimer: null
  };

  // YouTube IFrame Player API (youtube-nocookie.com — 0.5s instant playback, HD 1080p, zero server CPU load)
  let ytApiLoaded = false;
  let ytApiReady = false;
  let ytPlayer = null;
  let ytPlayerReady = false;
  let pendingPlayRequest = null;

  const els = {
    btnHome: document.getElementById('btnHome'),
    searchForm: document.getElementById('searchForm'),
    searchInput: document.getElementById('searchInput'),
    btnClearSearch: document.getElementById('btnClearSearch'),
    btnKeyboard: document.getElementById('btnKeyboard'),
    navBtns: document.querySelectorAll('.nav-btn'),
    suggestBar: document.getElementById('suggestBar'),
    viewBrowse: document.getElementById('viewBrowse'),
    viewPlayer: document.getElementById('viewPlayer'),
    categoryStrip: document.getElementById('categoryStrip'),
    recentSearchStrip: document.getElementById('recentSearchStrip'),
    listHeading: document.getElementById('listHeading'),
    sortPills: document.getElementById('sortPills'),
    sortBtns: document.querySelectorAll('.sort-btn'),
    statusBadge: document.getElementById('statusBadge'),
    videoGrid: document.getElementById('videoGrid'),
    loadMoreWrap: document.getElementById('loadMoreWrap'),
    btnLoadMore: document.getElementById('btnLoadMore'),
    ytEmbedHost: document.getElementById('ytEmbedHost'),
    playerOverlay: document.getElementById('playerOverlay'),
    overlayText: document.getElementById('overlayText'),
    npTitle: document.getElementById('npTitle'),
    npAuthor: document.getElementById('npAuthor'),
    btnPrev: document.getElementById('btnPrev'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    btnNext: document.getElementById('btnNext'),
    btnFav: document.getElementById('btnFav'),
    btnAutoNext: document.getElementById('btnAutoNext'),
    btnBackToBrowse: document.getElementById('btnBackToBrowse'),
    queueList: document.getElementById('queueList'),
    miniBar: document.getElementById('miniBar'),
    miniOpen: document.getElementById('miniOpen'),
    miniThumb: document.getElementById('miniThumb'),
    miniTitle: document.getElementById('miniTitle'),
    miniAuthor: document.getElementById('miniAuthor'),
    miniPlayPause: document.getElementById('miniPlayPause'),
    miniNext: document.getElementById('miniNext'),
    kbdDrawer: document.getElementById('kbdDrawer'),
    kbdSuggestions: document.getElementById('kbdSuggestions'),
    kbdRows: document.getElementById('kbdRows'),
    btnCloseKbd: document.getElementById('btnCloseKbd'),
    toast: document.getElementById('toast')
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
  }

  function escapeHtml(str) {
    return (str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function setLoading(isLoading, label = 'Đang tải...') {
    els.statusBadge.textContent = label;
    els.statusBadge.classList.toggle('hidden', !isLoading);
  }

  // --- YOUTUBE IFRAME API (NO-COOKIE) ---
  function loadYouTubeApi() {
    if (ytApiLoaded) return;
    ytApiLoaded = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  }

  window.onYouTubeIframeAPIReady = () => {
    ytApiReady = true;
    if (pendingPlayRequest) {
      const req = pendingPlayRequest;
      pendingPlayRequest = null;
      mountOrLoadYtPlayer(req.videoId, req.startSeconds);
    }
  };

  function mountOrLoadYtPlayer(videoId, startSeconds = 0) {
    if (!ytApiReady || !window.YT || !window.YT.Player) {
      pendingPlayRequest = { videoId, startSeconds };
      loadYouTubeApi();
      return;
    }

    if (ytPlayer && ytPlayerReady) {
      try {
        ytPlayer.loadVideoById({ videoId, startSeconds: Math.floor(startSeconds || 0) });
        els.playerOverlay.classList.add('hidden');
        return;
      } catch {}
    }

    // Create fresh YT.Player using youtube-nocookie.com
    els.ytEmbedHost.innerHTML = '<div id="ytPlayerMount"></div>';
    ytPlayerReady = false;
    ytPlayer = new window.YT.Player('ytPlayerMount', {
      host: 'https://www.youtube-nocookie.com',
      videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 1,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        iv_load_policy: 3,
        fs: 1,
        start: Math.floor(startSeconds || 0),
        origin: window.location.origin
      },
      events: {
        onReady: (event) => {
          ytPlayerReady = true;
          els.playerOverlay.classList.add('hidden');
          try {
            const iframe = event.target.getIframe();
            if (iframe) {
              iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
              iframe.setAttribute('allowfullscreen', 'true');
            }
            event.target.playVideo();
          } catch {}
          if (pendingPlayRequest && pendingPlayRequest.videoId !== videoId) {
            const nextReq = pendingPlayRequest;
            pendingPlayRequest = null;
            event.target.loadVideoById({ videoId: nextReq.videoId, startSeconds: Math.floor(nextReq.startSeconds || 0) });
          }
        },
        onStateChange: (event) => {
          const S = window.YT.PlayerState;
          if (event.data === S.PLAYING) {
            state.isPlaying = true;
            els.playerOverlay.classList.add('hidden');
            updatePlayPauseButtons();
          } else if (event.data === S.PAUSED) {
            state.isPlaying = false;
            updatePlayPauseButtons();
            savePlaybackSession();
          } else if (event.data === S.ENDED) {
            state.isPlaying = false;
            updatePlayPauseButtons();
            if (state.autoNext) {
              playNext();
            }
          }
        },
        onError: (event) => {
          els.playerOverlay.classList.add('hidden');
          // 101 / 150 = owner disabled embedding
          if (event.data === 101 || event.data === 150) {
            showToast('Chủ kênh khóa nhúng bài này, tự chuyển bài tiếp...');
          } else {
            showToast('Video này không phát được, đang chuyển bài tiếp...');
          }
          if (state.autoNext && state.queueIndex + 1 < state.queue.length) {
            setTimeout(playNext, 1200);
          }
        }
      }
    });
  }

  function getCurrentPlaybackTime() {
    try {
      if (ytPlayer && ytPlayerReady && typeof ytPlayer.getCurrentTime === 'function') {
        const t = ytPlayer.getCurrentTime();
        return Number.isFinite(t) ? t : 0;
      }
    } catch {}
    return 0;
  }

  function savePlaybackSession() {
    if (!state.currentVideo) return;
    saveJson(STORAGE_SESSION, {
      currentVideo: state.currentVideo,
      queue: state.queue.slice(0, 30),
      queueIndex: state.queueIndex,
      currentTime: Math.floor(getCurrentPlaybackTime()),
      savedAt: Date.now()
    });
  }

  // --- VIEW SWITCHING ---
  function switchView(view) {
    state.view = view;
    els.navBtns.forEach((b) => b.classList.toggle('active', b.dataset.view === view));

    const isPlayer = view === 'player';
    els.viewBrowse.classList.toggle('active', !isPlayer);
    els.viewPlayer.classList.toggle('active', isPlayer);

    updateMiniBar();

    if (view === 'favorites') {
      els.listHeading.textContent = `Bài hát yêu thích (${state.favorites.length})`;
      els.sortPills.classList.add('hidden');
      els.loadMoreWrap.classList.add('hidden');
      renderVideoGrid(state.favorites, 'Chưa có bài yêu thích. Khi đang nghe, bấm nút ♡ Lưu để thêm vào đây.');
    } else if (view === 'history') {
      els.listHeading.textContent = `Lịch sử đã nghe (${state.history.length})`;
      els.sortPills.classList.add('hidden');
      els.loadMoreWrap.classList.add('hidden');
      renderVideoGrid(state.history, 'Chưa có lịch sử phát.');
    } else if (view === 'browse') {
      els.listHeading.textContent = state.activeCategoryLabel || '🔥 Thịnh hành Việt Nam';
      els.sortPills.classList.toggle('hidden', state.lastQuery === '__TRENDING__');
      els.loadMoreWrap.classList.toggle('hidden', !state.hasMore);
      renderVideoGrid(state.videos);
    }
  }

  function updateMiniBar() {
    const show = Boolean(state.currentVideo) && state.view !== 'player';
    els.miniBar.classList.toggle('hidden', !show);
    if (show && state.currentVideo) {
      els.miniThumb.src = state.currentVideo.thumbnail;
      els.miniTitle.textContent = state.currentVideo.title;
      els.miniAuthor.textContent = state.currentVideo.author || 'HaoCarTube';
    }
  }

  // --- CATEGORIES & RECENT SEARCHES ---
  function renderCategories() {
    els.categoryStrip.innerHTML = PRESET_CATEGORIES.map((cat) => `
      <button class="chip-btn ${state.activeCategory === cat.query ? 'active' : ''}" data-query="${escapeHtml(cat.query)}" data-label="${escapeHtml(cat.label)}">
        ${escapeHtml(cat.label)}
      </button>
    `).join('');

    els.categoryStrip.querySelectorAll('.chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.query;
        const label = btn.dataset.label;
        state.activeCategory = q;
        state.activeCategoryLabel = label;
        renderCategories();
        runSearch(q, label, false);
      });
    });
  }

  function renderRecentSearches() {
    if (!state.recentSearches.length) {
      els.recentSearchStrip.classList.add('hidden');
      return;
    }
    els.recentSearchStrip.classList.remove('hidden');
    els.recentSearchStrip.innerHTML = state.recentSearches.map((term) => `
      <button class="chip-btn recent" data-term="${escapeHtml(term)}">🕒 ${escapeHtml(term)}</button>
    `).join('');

    els.recentSearchStrip.querySelectorAll('.chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const term = btn.dataset.term;
        els.searchInput.value = term;
        toggleClearBtn();
        runSearch(term, `Kết quả: "${term}"`, true);
      });
    });
  }

  function addRecentSearch(term) {
    const clean = term.trim();
    if (!clean) return;
    state.recentSearches = [clean, ...state.recentSearches.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 10);
    saveJson(STORAGE_SEARCHES, state.recentSearches);
    renderRecentSearches();
  }

  // --- SEARCH & TRENDING ---
  async function loadTrending() {
    closeKeyboard();
    hideSuggestions();
    state.lastQuery = '__TRENDING__';
    state.activeCategory = '__TRENDING__';
    state.activeCategoryLabel = '🔥 Thịnh hành Việt Nam';
    state.hasMore = false;
    renderCategories();
    if (state.view !== 'browse') switchView('browse');
    els.sortPills.classList.add('hidden');
    els.loadMoreWrap.classList.add('hidden');
    els.listHeading.textContent = state.activeCategoryLabel;
    setLoading(true, 'Đang tải thịnh hành...');
    try {
      const resp = await fetch('/api/trending');
      const data = await resp.json();
      state.videos = data.videos || [];
      els.listHeading.textContent = `${state.activeCategoryLabel} (${state.videos.length})`;
      renderVideoGrid(state.videos, 'Không tải được danh sách thịnh hành.');
    } catch {
      showToast('Lỗi tải thịnh hành');
    } finally {
      setLoading(false);
    }
  }

  async function runSearch(query, headingLabel, saveHistory = true) {
    const q = (query || '').trim();
    if (!q) return;
    if (q === '__TRENDING__') return loadTrending();

    closeKeyboard();
    hideSuggestions();
    if (saveHistory) addRecentSearch(q);

    state.lastQuery = q;
    state.searchPage = 1;
    state.hasMore = false;
    els.loadMoreWrap.classList.add('hidden');
    els.sortPills.classList.remove('hidden');

    state.activeCategoryLabel = headingLabel || `Kết quả: "${q}"`;
    if (state.view !== 'browse') switchView('browse');
    els.listHeading.textContent = state.activeCategoryLabel;
    setLoading(true, 'Đang tìm...');

    try {
      const resp = await fetch(`/api/search?q=${encodeURIComponent(q)}&page=1&sort=${encodeURIComponent(state.sortMode)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Lỗi tìm kiếm');
      state.videos = data.videos || [];
      state.hasMore = Boolean(data.hasMore);
      els.listHeading.textContent = `${state.activeCategoryLabel} (${state.videos.length})`;
      els.loadMoreWrap.classList.toggle('hidden', !state.hasMore);
      renderVideoGrid(state.videos, 'Không tìm thấy video phù hợp.');
    } catch (err) {
      showToast(err.message || 'Lỗi kết nối server');
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreSearch() {
    if (!state.lastQuery || state.lastQuery === '__TRENDING__' || !state.hasMore) return;
    const nextPage = state.searchPage + 1;
    els.btnLoadMore.disabled = true;
    els.btnLoadMore.textContent = 'Đang tải thêm...';
    try {
      const resp = await fetch(`/api/search?q=${encodeURIComponent(state.lastQuery)}&page=${nextPage}&sort=${encodeURIComponent(state.sortMode)}`);
      const data = await resp.json();
      const existing = new Set(state.videos.map((v) => v.id));
      const added = (data.videos || []).filter((v) => !existing.has(v.id));
      state.searchPage = nextPage;
      state.hasMore = Boolean(data.hasMore) && added.length > 0;
      if (added.length) {
        state.videos = state.videos.concat(added);
        els.listHeading.textContent = `${state.activeCategoryLabel} (${state.videos.length})`;
        renderVideoGrid(state.videos);
      } else {
        showToast('Đã hiển thị hết kết quả');
      }
      els.loadMoreWrap.classList.toggle('hidden', !state.hasMore);
    } catch {
      showToast('Không tải thêm được, thử lại sau');
    } finally {
      els.btnLoadMore.disabled = false;
      els.btnLoadMore.textContent = 'Tải thêm video';
    }
  }

  async function fetchSuggestions(q) {
    const trimmed = q.trim();
    if (trimmed.length < 1) {
      hideSuggestions();
      return;
    }
    try {
      const resp = await fetch(`/api/suggest?q=${encodeURIComponent(trimmed)}`);
      const data = await resp.json();
      renderSuggestions(data.suggestions || []);
    } catch {}
  }

  function renderSuggestions(list) {
    const html = list.map((item) => `
      <button type="button" class="suggest-pill" data-s="${escapeHtml(item)}">${escapeHtml(item)}</button>
    `).join('');

    els.kbdSuggestions.innerHTML = html;
    els.kbdSuggestions.querySelectorAll('.suggest-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.s;
        els.searchInput.value = val;
        toggleClearBtn();
        runSearch(val, `Kết quả: "${val}"`, true);
      });
    });

    if (els.kbdDrawer.classList.contains('hidden') && list.length > 0) {
      els.suggestBar.innerHTML = html;
      els.suggestBar.classList.remove('hidden');
      els.suggestBar.querySelectorAll('.suggest-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.s;
          els.searchInput.value = val;
          toggleClearBtn();
          runSearch(val, `Kết quả: "${val}"`, true);
        });
      });
    } else {
      els.suggestBar.classList.add('hidden');
    }
  }

  function hideSuggestions() {
    els.suggestBar.classList.add('hidden');
    els.suggestBar.innerHTML = '';
    els.kbdSuggestions.innerHTML = '';
  }

  // --- VIDEO GRID ---
  function renderVideoGrid(videos, emptyMsg = 'Không có video nào.') {
    if (!videos || !videos.length) {
      els.videoGrid.innerHTML = `<div class="empty-state">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    els.videoGrid.innerHTML = videos.map((v, idx) => `
      <button class="video-card" data-idx="${idx}">
        <div class="thumb-wrap">
          <img src="${escapeHtml(v.thumbnail)}" alt="" loading="lazy" />
          ${v.duration ? `<span class="duration-tag">${escapeHtml(v.duration)}</span>` : ''}
        </div>
        <div class="card-body">
          <div class="card-title">${escapeHtml(v.title)}</div>
          <div class="card-meta">${escapeHtml(v.author || 'YouTube')}${v.ago ? ' • ' + escapeHtml(v.ago) : ''}</div>
        </div>
      </button>
    `).join('');

    els.videoGrid.querySelectorAll('.video-card').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.idx);
        const picked = videos[idx];
        if (!picked) return;
        state.queue = videos.slice(idx).concat(videos.slice(0, idx));
        state.queueIndex = 0;
        playVideo(picked, true, 0);
      });
    });
  }

  // --- PLAYER & QUEUE ---
  function isFavorite(id) {
    return state.favorites.some((f) => f.id === id);
  }

  function updateFavButton() {
    if (!state.currentVideo) return;
    const fav = isFavorite(state.currentVideo.id);
    els.btnFav.textContent = fav ? '♥ Đã lưu' : '♡ Lưu';
    els.btnFav.classList.toggle('active', fav);
  }

  function addToHistory(video) {
    state.history = [video, ...state.history.filter((h) => h.id !== video.id)].slice(0, 40);
    saveJson(STORAGE_HIST, state.history);
  }

  function playVideo(video, loadRelated = false, resumeTime = 0) {
    if (!video || !video.id) return;
    state.currentVideo = video;
    addToHistory(video);
    switchView('player');

    els.npTitle.textContent = video.title;
    els.npAuthor.textContent = video.author || 'HaoCarTube';
    updateFavButton();
    renderQueue();
    updateMediaSession(video);

    els.overlayText.textContent = 'Đang mở video...';
    els.playerOverlay.classList.remove('hidden');

    mountOrLoadYtPlayer(video.id, resumeTime);
    savePlaybackSession();

    if (loadRelated) {
      fetchRelated(video);
    }
  }

  async function fetchRelated(video) {
    try {
      const resp = await fetch(`/api/related?id=${encodeURIComponent(video.id)}&title=${encodeURIComponent(video.title || '')}`);
      const data = await resp.json();
      if (data.videos && data.videos.length > 0) {
        const existingIds = new Set(state.queue.map((v) => v.id));
        const fresh = data.videos.filter((v) => !existingIds.has(v.id));
        if (fresh.length) {
          state.queue.splice(state.queueIndex + 1, 0, ...fresh.slice(0, 8));
          renderQueue();
        }
      }
    } catch {}
  }

  function playNext() {
    if (!state.queue.length) return;
    const nextIdx = state.queueIndex + 1;
    if (nextIdx < state.queue.length) {
      state.queueIndex = nextIdx;
      playVideo(state.queue[nextIdx], false, 0);
    } else {
      showToast('Đã hết danh sách phát');
    }
  }

  function playPrev() {
    if (!state.queue.length) return;
    if (getCurrentPlaybackTime() > 5 && ytPlayer && ytPlayerReady) {
      try { ytPlayer.seekTo(0, true); } catch {}
      return;
    }
    const prevIdx = state.queueIndex - 1;
    if (prevIdx >= 0) {
      state.queueIndex = prevIdx;
      playVideo(state.queue[prevIdx], false, 0);
    }
  }

  function renderQueue() {
    if (!state.queue.length) {
      els.queueList.innerHTML = '<div class="empty-state">Chưa có bài tiếp theo</div>';
      return;
    }

    els.queueList.innerHTML = state.queue.map((v, idx) => `
      <button class="queue-item ${idx === state.queueIndex ? 'playing' : ''}" data-qidx="${idx}">
        <img src="${escapeHtml(v.thumbnail)}" alt="" loading="lazy" />
        <div>
          <div class="queue-item-title">${escapeHtml(v.title)}</div>
          <div class="queue-item-author">${escapeHtml(v.author || '')} ${v.duration ? '• ' + escapeHtml(v.duration) : ''}</div>
        </div>
      </button>
    `).join('');

    els.queueList.querySelectorAll('.queue-item').forEach((item) => {
      item.addEventListener('click', () => {
        const idx = Number(item.dataset.qidx);
        state.queueIndex = idx;
        playVideo(state.queue[idx], false, 0);
      });
    });
  }

  function updatePlayPauseButtons() {
    els.btnPlayPause.textContent = state.isPlaying ? '⏸ Dừng' : '▶ Phát';
    els.miniPlayPause.textContent = state.isPlaying ? '⏸' : '▶';
  }

  function togglePlayPause() {
    if (!ytPlayer || !ytPlayerReady) return;
    try {
      if (state.isPlaying) ytPlayer.pauseVideo();
      else ytPlayer.playVideo();
    } catch {}
  }

  function updateMediaSession(video) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: video.title,
        artist: video.author || 'HaoCarTube',
        album: 'HaoCarTube',
        artwork: [{ src: video.thumbnail, sizes: '480x360', type: 'image/jpeg' }]
      });
      navigator.mediaSession.setActionHandler('play', () => { try { ytPlayer?.playVideo(); } catch {} });
      navigator.mediaSession.setActionHandler('pause', () => { try { ytPlayer?.pauseVideo(); } catch {} });
      navigator.mediaSession.setActionHandler('previoustrack', playPrev);
      navigator.mediaSession.setActionHandler('nexttrack', playNext);
    } catch {}
  }

  // --- ON-SCREEN LARGE TOUCH KEYBOARD ---
  const KEY_ROWS = [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm', '⌫'],
    ['XÓA', 'DẤU CÁCH', 'TÌM KIẾM']
  ];

  function buildKeyboard() {
    els.kbdRows.innerHTML = KEY_ROWS.map((row) => `
      <div class="kbd-row">
        ${row.map((k) => {
          let cls = 'kbd-key';
          if (k === '⌫' || k === 'XÓA') cls += ' wide';
          if (k === 'DẤU CÁCH') cls += ' space';
          if (k === 'TÌM KIẾM') cls += ' go';
          return `<button type="button" class="${cls}" data-key="${escapeHtml(k)}">${escapeHtml(k.toUpperCase())}</button>`;
        }).join('')}
      </div>
    `).join('');

    els.kbdRows.querySelectorAll('.kbd-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        if (key === '⌫') {
          els.searchInput.value = els.searchInput.value.slice(0, -1);
        } else if (key === 'XÓA') {
          els.searchInput.value = '';
        } else if (key === 'DẤU CÁCH') {
          els.searchInput.value += ' ';
        } else if (key === 'TÌM KIẾM') {
          runSearch(els.searchInput.value, `Kết quả: "${els.searchInput.value}"`, true);
          return;
        } else {
          els.searchInput.value += key;
        }
        toggleClearBtn();
        scheduleSuggest(els.searchInput.value);
      });
    });
  }

  function openKeyboard() {
    els.kbdDrawer.classList.remove('hidden');
    els.btnKeyboard.classList.add('active');
    els.suggestBar.classList.add('hidden');
    if (els.searchInput.value.trim()) {
      fetchSuggestions(els.searchInput.value);
    }
  }

  function closeKeyboard() {
    els.kbdDrawer.classList.add('hidden');
    els.btnKeyboard.classList.remove('active');
  }

  function toggleClearBtn() {
    els.btnClearSearch.classList.toggle('hidden', !els.searchInput.value.length);
  }

  function scheduleSuggest(val) {
    clearTimeout(state.suggestTimer);
    state.suggestTimer = setTimeout(() => fetchSuggestions(val), 220);
  }

  // --- EVENTS ---
  els.btnHome.addEventListener('click', () => {
    switchView('browse');
    if (!state.videos.length) loadTrending();
  });

  els.navBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  els.sortBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sortMode = btn.dataset.sort;
      els.sortBtns.forEach((b) => b.classList.toggle('active', b.dataset.sort === state.sortMode));
      if (state.lastQuery && state.lastQuery !== '__TRENDING__') {
        runSearch(state.lastQuery, state.activeCategoryLabel.replace(/\s*\(\d+\)$/, ''), false);
      }
    });
  });

  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch(els.searchInput.value, `Kết quả: "${els.searchInput.value}"`, true);
  });

  els.searchInput.addEventListener('input', () => {
    toggleClearBtn();
    scheduleSuggest(els.searchInput.value);
  });

  els.btnClearSearch.addEventListener('click', () => {
    els.searchInput.value = '';
    toggleClearBtn();
    hideSuggestions();
    els.searchInput.focus();
  });

  els.btnKeyboard.addEventListener('click', () => {
    if (els.kbdDrawer.classList.contains('hidden')) openKeyboard();
    else closeKeyboard();
  });

  els.btnCloseKbd.addEventListener('click', closeKeyboard);

  els.btnPrev.addEventListener('click', playPrev);
  els.btnNext.addEventListener('click', playNext);
  els.btnPlayPause.addEventListener('click', togglePlayPause);
  els.miniPlayPause.addEventListener('click', togglePlayPause);
  els.miniNext.addEventListener('click', playNext);
  els.miniOpen.addEventListener('click', () => switchView('player'));
  els.btnBackToBrowse.addEventListener('click', () => switchView('browse'));
  els.btnLoadMore.addEventListener('click', loadMoreSearch);

  els.btnFav.addEventListener('click', () => {
    if (!state.currentVideo) return;
    if (isFavorite(state.currentVideo.id)) {
      state.favorites = state.favorites.filter((f) => f.id !== state.currentVideo.id);
      showToast('Đã bỏ khỏi Yêu thích');
    } else {
      state.favorites = [state.currentVideo, ...state.favorites].slice(0, 60);
      showToast('Đã lưu vào Yêu thích');
    }
    saveJson(STORAGE_FAVS, state.favorites);
    updateFavButton();
  });

  els.btnAutoNext.addEventListener('click', () => {
    state.autoNext = !state.autoNext;
    els.btnAutoNext.classList.toggle('active', state.autoNext);
    els.btnAutoNext.textContent = state.autoNext ? '🔁 Tự phát' : '⏹ Dừng sau bài';
    showToast(state.autoNext ? 'Đã bật tự động phát tiếp' : 'Đã tắt tự động phát tiếp');
  });

  setInterval(() => {
    if (state.currentVideo && state.isPlaying) {
      savePlaybackSession();
    }
  }, 4000);
  document.addEventListener('visibilitychange', savePlaybackSession);

  // Init
  loadYouTubeApi();
  buildKeyboard();
  renderCategories();
  renderRecentSearches();

  const lastSession = loadJson(STORAGE_SESSION, null);
  if (lastSession && lastSession.currentVideo && (Date.now() - (lastSession.savedAt || 0) < 12 * 3600 * 1000)) {
    state.queue = Array.isArray(lastSession.queue) && lastSession.queue.length ? lastSession.queue : [lastSession.currentVideo];
    state.queueIndex = Math.max(0, Math.min(lastSession.queueIndex || 0, state.queue.length - 1));
    playVideo(lastSession.currentVideo, false, lastSession.currentTime || 0);
    fetch('/api/trending')
      .then((r) => r.json())
      .then((d) => {
        if (d.videos?.length) {
          state.videos = d.videos;
          state.hasMore = false;
          state.lastQuery = '__TRENDING__';
          state.activeCategoryLabel = '🔥 Thịnh hành Việt Nam';
        }
      })
      .catch(() => {});
  } else {
    loadTrending();
  }
})();
