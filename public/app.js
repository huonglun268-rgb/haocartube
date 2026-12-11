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
    lastQuery: '__TRENDING__',
    sortMode: 'trending',
    searchPage: 1,
    hasMore: false,
    videos: [],
    queue: [],
    queueIndex: -1,
    currentVideo: null,
    autoNext: true,
    audioOnly: false,
    retryCount: 0,
    favorites: loadJson(STORAGE_FAVS, []),
    history: loadJson(STORAGE_HIST, []),
    recentSearches: loadJson(STORAGE_SEARCHES, []),
    suggestTimer: null
  };

  // DOM refs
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
    videoFrame: document.getElementById('videoFrame'),
    videoEl: document.getElementById('videoEl'),
    audioStage: document.getElementById('audioStage'),
    audioCover: document.getElementById('audioCover'),
    audioEl: document.getElementById('audioEl'),
    ytControls: document.getElementById('ytControls'),
    btnBackOverlay: document.getElementById('btnBackOverlay'),
    seekLeftBadge: document.getElementById('seekLeftBadge'),
    seekRightBadge: document.getElementById('seekRightBadge'),
    timeCurrent: document.getElementById('timeCurrent'),
    timeDuration: document.getElementById('timeDuration'),
    seekSlider: document.getElementById('seekSlider'),
    btnMute: document.getElementById('btnMute'),
    playerOverlay: document.getElementById('playerOverlay'),
    overlayText: document.getElementById('overlayText'),
    npTitle: document.getElementById('npTitle'),
    npAuthor: document.getElementById('npAuthor'),
    btnPrev: document.getElementById('btnPrev'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    btnNext: document.getElementById('btnNext'),
    btnFav: document.getElementById('btnFav'),
    btnAutoNext: document.getElementById('btnAutoNext'),
    btnFullscreen: document.getElementById('btnFullscreen'),
    btnAudioOnly: document.getElementById('btnAudioOnly'),
    btnAudioOnlyPill: document.getElementById('btnAudioOnlyPill'),
    btnPiP: document.getElementById('btnPiP'),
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
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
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
      els.miniAuthor.textContent = state.currentVideo.author || 'YouTube';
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
      if (state.videos[0]?.id) {
        fetch(`/api/prefetch/${encodeURIComponent(state.videos[0].id)}`).catch(() => {});
      }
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
      if (state.videos[0]?.id) {
        fetch(`/api/prefetch/${encodeURIComponent(state.videos[0].id)}`).catch(() => {});
      }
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
      const list = data.suggestions || [];
      renderSuggestions(list);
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
        // Start queue from this list
        state.queue = videos.slice(idx).concat(videos.slice(0, idx));
        state.queueIndex = 0;
        playVideo(picked, true);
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

  function getActiveMedia() {
    return state.audioOnly ? els.audioEl : els.videoEl;
  }

  function savePlaybackSession() {
    if (!state.currentVideo) return;
    const media = getActiveMedia();
    saveJson(STORAGE_SESSION, {
      currentVideo: state.currentVideo,
      queue: state.queue.slice(0, 30),
      queueIndex: state.queueIndex,
      audioOnly: state.audioOnly,
      currentTime: Number.isFinite(media.currentTime) ? Math.floor(media.currentTime) : 0,
      savedAt: Date.now()
    });
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  let controlsHideTimer = null;
  function showControls(autoHide = true) {
    els.ytControls.classList.add('visible');
    clearTimeout(controlsHideTimer);
    if (autoHide && !state.audioOnly && !getActiveMedia().paused) {
      controlsHideTimer = setTimeout(() => {
        els.ytControls.classList.remove('visible');
      }, 3200);
    }
  }

  function updateAudioModeUI() {
    els.btnAudioOnly.classList.toggle('active', state.audioOnly);
    els.btnAudioOnly.textContent = state.audioOnly ? '🎬 Video' : '🎧 Nghe nền';
    els.btnAudioOnlyPill.classList.toggle('active', state.audioOnly);
    els.btnAudioOnlyPill.textContent = state.audioOnly ? '🎬 Xem lại Video' : '🎧 Chỉ nghe nhạc';
    els.audioStage.classList.toggle('hidden', !state.audioOnly);
    els.videoEl.classList.toggle('hidden', state.audioOnly);
    els.btnFullscreen.classList.toggle('hidden', state.audioOnly);
    els.btnPiP.classList.toggle('hidden', state.audioOnly);
    if (state.audioOnly) showControls(false);
  }

  async function playVideo(video, loadRelated = false, resumeTime = 0, isRetry = false) {
    if (!video || !video.id) return;
    if (!isRetry) state.retryCount = 0;
    state.currentVideo = video;
    addToHistory(video);
    switchView('player');

    els.npTitle.textContent = video.title;
    els.npAuthor.textContent = video.author || 'YouTube';
    updateFavButton();
    updateAudioModeUI();
    renderQueue();
    updateMediaSession(video);

    // Stop inactive element cleanly without triggering error handlers
    els.videoEl.pause();
    els.audioEl.pause();

    els.overlayText.textContent = state.audioOnly
      ? 'Đang kết nối luồng nhạc nền...'
      : 'Đang kết nối luồng video...';
    els.playerOverlay.classList.remove('hidden');

    const cacheBust = isRetry ? `?r=${Date.now()}` : '';
    const media = getActiveMedia();
    if (state.audioOnly) {
      els.videoEl.removeAttribute('src');
      els.audioCover.src = video.thumbnail || '';
      els.audioEl.src = `/api/audio/${encodeURIComponent(video.id)}${cacheBust}`;
      els.audioEl.load();
    } else {
      els.audioEl.removeAttribute('src');
      els.videoEl.poster = video.thumbnail || '';
      els.videoEl.src = `/api/stream/${encodeURIComponent(video.id)}${cacheBust}`;
      els.videoEl.load();
    }

    if (resumeTime > 2) {
      const seekOnce = () => {
        try { media.currentTime = resumeTime; } catch {}
        media.removeEventListener('loadedmetadata', seekOnce);
      };
      media.addEventListener('loadedmetadata', seekOnce);
    }

    try {
      await media.play();
    } catch {
      // Autoplay may wait for user tap in some WebViews
    }

    savePlaybackSession();

    if (loadRelated) {
      fetchRelatedAndPrefetch(video);
    } else {
      prefetchNextInQueue();
    }
  }

  async function fetchRelatedAndPrefetch(video) {
    try {
      const resp = await fetch(`/api/related?id=${encodeURIComponent(video.id)}&title=${encodeURIComponent(video.title || '')}`);
      const data = await resp.json();
      if (data.videos && data.videos.length > 0) {
        const existingIds = new Set(state.queue.map((v) => v.id));
        const fresh = data.videos.filter((v) => !existingIds.has(v.id));
        if (fresh.length) {
          // Put fresh related tracks right after current track for better auto-next
          state.queue.splice(state.queueIndex + 1, 0, ...fresh.slice(0, 8));
          renderQueue();
        }
      }
    } catch {}
    prefetchNextInQueue();
  }

  function prefetchNextInQueue() {
    const next = state.queue[state.queueIndex + 1];
    if (next && next.id) {
      const mode = state.audioOnly ? 'audio' : 'video';
      fetch(`/api/prefetch/${encodeURIComponent(next.id)}?mode=${mode}`).catch(() => {});
    }
  }

  function playNext() {
    if (!state.queue.length) return;
    const nextIdx = state.queueIndex + 1;
    if (nextIdx < state.queue.length) {
      state.queueIndex = nextIdx;
      playVideo(state.queue[nextIdx], false);
    } else {
      showToast('Đã hết danh sách phát');
    }
  }

  function playPrev() {
    if (!state.queue.length) return;
    const media = getActiveMedia();
    if (media.currentTime > 5) {
      media.currentTime = 0;
      return;
    }
    const prevIdx = state.queueIndex - 1;
    if (prevIdx >= 0) {
      state.queueIndex = prevIdx;
      playVideo(state.queue[prevIdx], false);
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
        playVideo(state.queue[idx], false);
      });
    });
  }

  function updatePlayPauseButtons() {
    const paused = getActiveMedia().paused;
    els.btnPlayPause.textContent = paused ? '▶' : '⏸';
    els.miniPlayPause.textContent = paused ? '▶' : '⏸';
    if (paused) showControls(false);
    else showControls(true);
  }

  function togglePlayPause() {
    const media = getActiveMedia();
    if (!media.src) return;
    if (media.paused) {
      media.play().catch(() => {});
    } else {
      media.pause();
    }
  }

  function updateMediaSession(video) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: video.title,
        artist: video.author || 'HaoCarTube',
        album: state.audioOnly ? 'HaoCarTube • Nghe nhạc nền' : 'HaoCarTube',
        artwork: [{ src: video.thumbnail, sizes: '480x360', type: 'image/jpeg' }]
      });
      navigator.mediaSession.setActionHandler('play', () => getActiveMedia().play());
      navigator.mediaSession.setActionHandler('pause', () => getActiveMedia().pause());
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
    if (!state.videos.length) {
      runSearch(PRESET_CATEGORIES[0].query, PRESET_CATEGORIES[0].label, false);
    }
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
  els.btnBackOverlay.addEventListener('click', () => switchView('browse'));
  els.btnLoadMore.addEventListener('click', loadMoreSearch);

  // Authentic YouTube Touch Gestures on Video Frame:
  // Single tap: show/hide controls | Double tap left/right: seek -10s / +10s
  let lastTapTime = 0;
  let lastTapSide = null;
  let singleTapTimer = null;
  let seekBadgeTimer = null;

  function flashSeekBadge(side) {
    const badge = side === 'left' ? els.seekLeftBadge : els.seekRightBadge;
    badge.classList.remove('hidden');
    clearTimeout(seekBadgeTimer);
    seekBadgeTimer = setTimeout(() => {
      els.seekLeftBadge.classList.add('hidden');
      els.seekRightBadge.classList.add('hidden');
    }, 700);
  }

  els.videoFrame.addEventListener('click', (e) => {
    if (e.target.closest('button, input')) return;
    const rect = els.videoFrame.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const side = relX < 0.35 ? 'left' : (relX > 0.65 ? 'right' : 'center');
    const now = Date.now();

    if (now - lastTapTime < 300 && side !== 'center' && side === lastTapSide) {
      clearTimeout(singleTapTimer);
      const media = getActiveMedia();
      const delta = side === 'left' ? -10 : 10;
      if (Number.isFinite(media.duration)) {
        media.currentTime = Math.max(0, Math.min(media.duration, media.currentTime + delta));
      }
      flashSeekBadge(side);
      lastTapTime = 0;
      return;
    }

    lastTapTime = now;
    lastTapSide = side;
    clearTimeout(singleTapTimer);
    singleTapTimer = setTimeout(() => {
      if (els.ytControls.classList.contains('visible') && !state.audioOnly && !getActiveMedia().paused) {
        els.ytControls.classList.remove('visible');
      } else {
        showControls(true);
      }
    }, 240);
  });

  // Scrubber & Mute
  let isSeeking = false;
  els.seekSlider.addEventListener('input', () => {
    isSeeking = true;
    const media = getActiveMedia();
    if (Number.isFinite(media.duration) && media.duration > 0) {
      const target = (Number(els.seekSlider.value) / 100) * media.duration;
      els.timeCurrent.textContent = formatTime(target);
    }
    showControls(true);
  });
  els.seekSlider.addEventListener('change', () => {
    const media = getActiveMedia();
    if (Number.isFinite(media.duration) && media.duration > 0) {
      media.currentTime = (Number(els.seekSlider.value) / 100) * media.duration;
    }
    isSeeking = false;
    showControls(true);
  });

  els.btnMute.addEventListener('click', () => {
    const media = getActiveMedia();
    media.muted = !media.muted;
    els.btnMute.textContent = media.muted ? '🔇' : '🔊';
    showControls(true);
  });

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
    showToast(state.autoNext ? 'Đã bật tự động phát tiếp' : 'Đã tắt tự động phát tiếp');
    showControls(true);
  });

  els.btnFullscreen.addEventListener('click', () => {
    const v = els.videoEl;
    if (v.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    } else if (els.videoFrame.requestFullscreen) {
      els.videoFrame.requestFullscreen().catch(() => {});
    }
  });

  // Audio-Only (Background Mode) toggle — preserves exact timestamp!
  function toggleAudioOnlyMode() {
    const currentPos = Number.isFinite(getActiveMedia().currentTime) ? getActiveMedia().currentTime : 0;
    state.audioOnly = !state.audioOnly;
    updateAudioModeUI();
    showToast(state.audioOnly ? '🎧 Chế độ Chỉ nghe nhạc (Chạy nền + Tiết kiệm 4G)' : '🎬 Đã chuyển về chế độ Video');
    if (state.currentVideo) {
      playVideo(state.currentVideo, false, currentPos);
    }
  }
  els.btnAudioOnly.addEventListener('click', toggleAudioOnlyMode);
  els.btnAudioOnlyPill.addEventListener('click', toggleAudioOnlyMode);

  // Picture-in-Picture (PiP) toggle
  els.btnPiP.addEventListener('click', async () => {
    const v = els.videoEl;
    if (state.audioOnly || !v.src) {
      showToast('Hãy mở chế độ Video để dùng PiP');
      return;
    }
    try {
      if (v.webkitSupportsPresentationMode && typeof v.webkitSetPresentationMode === 'function') {
        const nextMode = v.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        v.webkitSetPresentationMode(nextMode);
      } else if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') {
        await v.requestPictureInPicture();
      } else {
        showToast('Màn hình/trình duyệt này không hỗ trợ PiP nổi (hãy dùng 🎧 Chỉ nghe nhạc khi mở Map)');
      }
    } catch {
      showToast('Không bật được PiP trên trình duyệt này (hãy dùng 🎧 Chỉ nghe nhạc)');
    }
  });

  // Bind lifecycle events for BOTH videoEl and audioEl
  function bindMediaEvents(el, isAudio) {
    el.addEventListener('playing', () => {
      if (state.audioOnly !== isAudio) return;
      els.playerOverlay.classList.add('hidden');
      updatePlayPauseButtons();
    });
    el.addEventListener('canplay', () => {
      if (state.audioOnly !== isAudio) return;
      els.playerOverlay.classList.add('hidden');
    });
    el.addEventListener('pause', () => {
      if (state.audioOnly !== isAudio) return;
      updatePlayPauseButtons();
      savePlaybackSession();
    });
    el.addEventListener('waiting', () => {
      if (state.audioOnly !== isAudio) return;
      els.overlayText.textContent = isAudio ? 'Đang đệm nhạc nền...' : 'Đang đệm video...';
      els.playerOverlay.classList.remove('hidden');
    });
    el.addEventListener('timeupdate', () => {
      if (state.audioOnly !== isAudio || isSeeking) return;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        els.timeCurrent.textContent = formatTime(el.currentTime);
        els.timeDuration.textContent = formatTime(el.duration);
        els.seekSlider.value = ((el.currentTime / el.duration) * 100).toFixed(2);
      }
    });
    el.addEventListener('loadedmetadata', () => {
      if (state.audioOnly !== isAudio) return;
      if (Number.isFinite(el.duration)) {
        els.timeDuration.textContent = formatTime(el.duration);
      }
    });
    el.addEventListener('ended', () => {
      if (state.audioOnly !== isAudio) return;
      if (state.autoNext) playNext();
    });
    el.addEventListener('error', () => {
      if (state.audioOnly !== isAudio || !el.getAttribute('src')) return;
      // Ignore abort errors caused by switching tracks
      if (el.error && el.error.code === 1) return;

      const curPos = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      if (state.currentVideo && state.retryCount < 2) {
        state.retryCount += 1;
        els.overlayText.textContent = `Đang kết nối lại (${state.retryCount}/2)...`;
        els.playerOverlay.classList.remove('hidden');
        setTimeout(() => {
          if (state.currentVideo) {
            playVideo(state.currentVideo, false, curPos, true);
          }
        }, 900);
        return;
      }

      els.playerOverlay.classList.add('hidden');
      showToast('Luồng video này bị lỗi, đang chuyển bài tiếp...');
      if (state.autoNext && state.queueIndex + 1 < state.queue.length) {
        setTimeout(playNext, 1500);
      }
    });
  }

  bindMediaEvents(els.videoEl, false);
  bindMediaEvents(els.audioEl, true);

  // Periodically save current playback position so reopening jumps right back to "Đang phát"
  setInterval(() => {
    if (state.currentVideo && !getActiveMedia().paused) {
      savePlaybackSession();
    }
  }, 4000);
  document.addEventListener('visibilitychange', savePlaybackSession);

  // Init
  buildKeyboard();
  renderCategories();
  renderRecentSearches();

  // Auto-restore last playing session (within 12 hours) directly into "Đang phát"
  const lastSession = loadJson(STORAGE_SESSION, null);
  if (lastSession && lastSession.currentVideo && (Date.now() - (lastSession.savedAt || 0) < 12 * 3600 * 1000)) {
    state.queue = Array.isArray(lastSession.queue) && lastSession.queue.length ? lastSession.queue : [lastSession.currentVideo];
    state.queueIndex = Math.max(0, Math.min(lastSession.queueIndex || 0, state.queue.length - 1));
    state.audioOnly = Boolean(lastSession.audioOnly);
    updateAudioModeUI();
    playVideo(lastSession.currentVideo, false, lastSession.currentTime || 0);
    // Load trending list quietly in background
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
