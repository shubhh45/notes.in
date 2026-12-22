/* =========================================================
   MULTIVERSE NOTES — MAIN APPLICATION CONTROLLER
   Connected to Python Flask Backend with Admin-Only Auth
   ========================================================= */

(function () {
  'use strict';

  const EMOJIS = ['⚡', '📘', '📐', '⚛️', '💻', '🧠', '🔬', '🧪', '📊', '⚙️', '🛡️', '🕸️', '🔥', '📚', '🎯', '🚀'];
  const particleEngine = new window.HeroParticleEngine(document.getElementById('heroCanvas'));

  const state = {
    themeId: localStorage.getItem('multiverse-notes-theme') || 'ironman',
    isAdmin: false,
    adminUsername: null,
    sections: [],
    subsections: [],
    notes: [],
    activeView: 'all', // 'all' | 'pinned' | 'recent' | 'section' | 'subsection'
    activeSectionId: null,
    activeSubsectionId: null,
    expandedSections: new Set(),
    filterType: 'all',
    searchQuery: '',
    sortBy: 'newest',
    layout: 'grid',
    selectedFiles: [],
    activeUploadTab: 'fileTab',
    previewNoteId: null,
    confirmCallback: null
  };

  /* ---------------------------------------------------------
     DOM HELPERS
     --------------------------------------------------------- */
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes = 0) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i++;
    }
    return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
  }

  function formatDate(ts) {
    const d = new Date(ts || Date.now());
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function getExt(fileName = '') {
    const parts = fileName.toLowerCase().split('.');
    return parts.length > 1 ? parts.pop() : '';
  }

  function typeBadgeInfo(note) {
    const ext = getExt(note.fileName);
    switch (note.type) {
      case 'pdf': return { label: 'PDF', cls: 'type-pdf' };
      case 'image': return { label: (ext || 'IMG').toUpperCase(), cls: 'type-image' };
      case 'note': return { label: 'NOTE', cls: 'type-note' };
      case 'code': return { label: (ext || 'TXT').toUpperCase(), cls: 'type-code' };
      default: return { label: (ext || 'FILE').toUpperCase(), cls: 'type-doc' };
    }
  }

  function renderMarkdown(raw = '') {
    const escaped = escapeHtml(raw);
    const lines = escaped.split(/\r?\n/);
    let html = '';
    let inList = false;

    const inlineFormat = (line) => line
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      if (trimmed.startsWith('### ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h3>${inlineFormat(trimmed.slice(4))}</h3>`;
      } else if (trimmed.startsWith('## ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h2>${inlineFormat(trimmed.slice(3))}</h2>`;
      } else if (trimmed.startsWith('# ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h1>${inlineFormat(trimmed.slice(2))}</h1>`;
      } else if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inlineFormat(trimmed.replace(/^([-*]|\d+\.)\s+/, ''))}</li>`;
      } else if (trimmed.startsWith('&gt; ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid rgb(var(--accent-rgb));background:rgba(var(--accent-rgb),0.08);border-radius:0 8px 8px 0;">${inlineFormat(trimmed.slice(5))}</blockquote>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<p style="margin:6px 0;">${inlineFormat(trimmed)}</p>`;
      }
    }
    if (inList) html += '</ul>';
    return html || '<p style="color:var(--text-muted)">Empty note.</p>';
  }

  function showToast(message, isError = false) {
    const container = $('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' error' : ''}`;
    toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('out');
      setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  /* ---------------------------------------------------------
     API CLIENT (Python Flask Backend)
     --------------------------------------------------------- */
  async function apiFetch(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.json);
      delete options.json;
    }
    const resp = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers
    });

    let data = null;
    const ct = resp.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      data = await resp.json();
    } else if (!resp.ok) {
      data = { error: await resp.text() };
    }

    if (resp.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/change-password')) {
      setAdminState(false, null);
      openAdminLoginModal();
      throw new Error((data && data.error) || 'Admin login required.');
    }

    if (!resp.ok) {
      throw new Error((data && data.error) || `Request failed (${resp.status})`);
    }
    return data;
  }

  function setAdminState(isAdmin, username = null) {
    state.isAdmin = Boolean(isAdmin);
    state.adminUsername = isAdmin ? (username || 'admin') : null;
    document.body.classList.toggle('is-admin', state.isAdmin);
    $('adminUsernameBadge').textContent = state.adminUsername || 'Admin';
    $('adminDropdownName').textContent = state.adminUsername || 'admin';
    $('roleStatusText').textContent = state.isAdmin
      ? `ADMIN CLEARANCE • ${state.adminUsername.toUpperCase()}`
      : 'STUDENT VIEW • READ ONLY';
    renderAll();
  }

  function requireAdminUI() {
    if (!state.isAdmin) {
      showToast('Admin login required for this action', true);
      openAdminLoginModal();
      return false;
    }
    return true;
  }

  /* ---------------------------------------------------------
     THEME ENGINE
     --------------------------------------------------------- */
  function applyTheme(themeId, originEvent = null) {
    const theme = window.MARVEL_THEMES[themeId] || window.MARVEL_THEMES.ironman;
    state.themeId = theme.id;

    if (originEvent) {
      const ripple = $('themeRipple');
      ripple.style.left = `${originEvent.clientX || window.innerWidth / 2}px`;
      ripple.style.top = `${originEvent.clientY || 60}px`;
      ripple.classList.remove('active');
      void ripple.offsetWidth;
      ripple.classList.add('active');
    }

    document.documentElement.setAttribute('data-theme', theme.id);
    try { localStorage.setItem('multiverse-notes-theme', theme.id); } catch (_) {}

    $('brandEmblem').innerHTML = theme.emblem;
    $('brandHeroTag').textContent = theme.archiveLabel;
    $('heroBannerEmblem').innerHTML = theme.emblem;
    $('heroWatermark').innerHTML = theme.emblem;
    $('emptyEmblem').innerHTML = theme.emblem;
    $('heroProtocolBadge').textContent = theme.protocol;
    $('currentThemeLabel').textContent = theme.name;

    if (state.activeView === 'all' || state.activeView === 'pinned' || state.activeView === 'recent') {
      $('pageSubtitle').textContent = theme.quote;
    }

    particleEngine.setTheme(theme);

    document.querySelectorAll('.theme-option-card').forEach((el) => {
      el.classList.toggle('active', el.dataset.themeId === theme.id);
    });
    document.querySelectorAll('.hero-pill-btn').forEach((el) => {
      el.classList.toggle('active', el.dataset.themeId === theme.id);
    });
  }

  function renderThemeSelectors() {
    const grid = $('themeGrid');
    const strip = $('quickThemePills');
    const themes = Object.values(window.MARVEL_THEMES);

    grid.innerHTML = themes.map((t) => `
      <button type="button" class="theme-option-card${t.id === state.themeId ? ' active' : ''}"
        data-theme-id="${t.id}"
        style="--opt-accent:${t.accent};--opt-accent-2:${t.accent2};">
        <div class="theme-opt-top">
          <div class="theme-opt-icon">${t.emblem}</div>
          <div class="theme-swatch-pair">
            <span style="background:${t.accent}"></span>
            <span style="background:${t.accent2}"></span>
          </div>
        </div>
        <div>
          <div class="theme-opt-name">${escapeHtml(t.name)}</div>
          <div class="theme-opt-sub">${escapeHtml(t.archiveLabel)}</div>
        </div>
      </button>
    `).join('');

    strip.innerHTML = themes.map((t) => `
      <button type="button" class="hero-pill-btn${t.id === state.themeId ? ' active' : ''}"
        data-theme-id="${t.id}"
        style="--pill-accent:${t.accent};">
        <span class="hero-pill-dot" style="background:linear-gradient(135deg,${t.accent},${t.accent2})"></span>
        <span>${escapeHtml(t.name)}</span>
      </button>
    `).join('');

    document.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = btn.dataset.themeId;
        applyTheme(id, e);
        $('themeDock').classList.add('hidden');
        showToast(`${window.MARVEL_THEMES[id].name} theme activated`);
      });
    });
  }

  /* ---------------------------------------------------------
     DATA LOADING
     --------------------------------------------------------- */
  async function loadAllData() {
    const data = await apiFetch('/api/data');
    state.sections = data.sections || [];
    state.subsections = data.subsections || [];
    state.notes = data.notes || [];

    if (state.expandedSections.size === 0 && state.sections.length > 0) {
      state.expandedSections.add(state.sections[0].id);
    }

    renderAll();
  }

  async function initSessionAndData() {
    if (window.location.protocol === 'file:') {
      $('serverWarningBanner').classList.remove('hidden');
      showToast('Start Python server (python app.py) to use Admin Login & uploads', true);
      return;
    }

    try {
      const [me, data] = await Promise.all([
        apiFetch('/api/auth/me'),
        apiFetch('/api/data')
      ]);
      state.sections = data.sections || [];
      state.subsections = data.subsections || [];
      state.notes = data.notes || [];
      if (state.expandedSections.size === 0 && state.sections.length > 0) {
        state.expandedSections.add(state.sections[0].id);
      }
      setAdminState(me.authenticated, me.username);
    } catch (err) {
      console.error('Init failed:', err);
      $('serverWarningBanner').classList.remove('hidden');
      showToast('Could not reach Python backend server', true);
    }
  }

  /* ---------------------------------------------------------
     RENDERING
     --------------------------------------------------------- */
  function renderAll() {
    renderCountsAndStats();
    renderSidebarTree();
    renderHeroHeader();
    renderShelf();
    renderNotes();
    updateStorageBar();
  }

  function renderCountsAndStats() {
    const totalNotes = state.notes.length;
    const pinnedCount = state.notes.filter((n) => n.pinned).length;
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentCount = state.notes.filter((n) => (n.createdAt || 0) >= weekAgo).length;

    $('countAll').textContent = totalNotes;
    $('countPinned').textContent = pinnedCount;
    $('countRecent').textContent = recentCount;
    $('statSections').textContent = state.sections.length;
    $('statSubsections').textContent = state.subsections.length;
    $('statNotes').textContent = totalNotes;

    $('navAll').classList.toggle('active', state.activeView === 'all');
    $('navPinned').classList.toggle('active', state.activeView === 'pinned');
    $('navRecent').classList.toggle('active', state.activeView === 'recent');
  }

  function renderSidebarTree() {
    const tree = $('sectionsTree');
    if (state.sections.length === 0) {
      tree.innerHTML = `<div style="padding:14px 10px;font-size:0.78rem;color:var(--text-muted);text-align:center;">No subjects yet.${state.isAdmin ? ' Click <strong>+ New</strong> to create your first section.' : ''}</div>`;
      return;
    }

    tree.innerHTML = state.sections.map((sec) => {
      const subs = state.subsections.filter((s) => s.sectionId === sec.id);
      const secCount = state.notes.filter((n) => n.sectionId === sec.id).length;
      const expanded = state.expandedSections.has(sec.id);
      const isSecActive = state.activeView === 'section' && state.activeSectionId === sec.id;

      const subsHtml = subs.map((sub) => {
        const subCount = state.notes.filter((n) => n.subsectionId === sub.id).length;
        const isSubActive = state.activeView === 'subsection' && state.activeSubsectionId === sub.id;
        return `
          <div class="tree-sub-row${isSubActive ? ' active' : ''}" data-select-sub="${sub.id}" data-parent-sec="${sec.id}">
            <span class="tree-sub-dot"></span>
            <span class="tree-sub-name" title="${escapeHtml(sub.name)}">${escapeHtml(sub.name)}</span>
            <span class="tree-sub-count">${subCount}</span>
            <div class="tree-actions admin-only">
              <button class="tiny-icon-btn" data-edit-sub="${sub.id}" title="Edit subsection">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button class="tiny-icon-btn danger" data-delete-sub="${sub.id}" title="Delete subsection">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/></svg>
              </button>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="tree-section${expanded ? ' expanded' : ''}" data-tree-sec="${sec.id}">
          <div class="tree-section-row${isSecActive ? ' active' : ''}" data-select-sec="${sec.id}">
            <button class="tree-chevron" data-toggle-sec="${sec.id}" aria-label="Toggle subsections">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="13" height="13">
                <path d="m9 18 6-6-6-6" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <span class="tree-emoji">${escapeHtml(sec.emoji || '📘')}</span>
            <div class="tree-sec-info">
              <span class="tree-sec-name">${escapeHtml(sec.name)}</span>
              <span class="tree-sec-meta">${escapeHtml(sec.code || 'SUBJ')} • ${secCount} note${secCount === 1 ? '' : 's'}</span>
            </div>
            <div class="tree-actions admin-only">
              <button class="tiny-icon-btn" data-add-sub-to="${sec.id}" title="Add subsection">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg>
              </button>
              <button class="tiny-icon-btn" data-edit-sec="${sec.id}" title="Edit section">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button class="tiny-icon-btn danger" data-delete-sec="${sec.id}" title="Delete section">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/></svg>
              </button>
            </div>
          </div>
          <div class="tree-subs-collapse">
            <div class="tree-subs-inner">
              ${subsHtml || (!state.isAdmin ? '<div style="padding:5px 8px;font-size:0.72rem;color:var(--text-muted)">No subsections</div>' : '')}
              <button class="tree-add-sub-btn admin-only" data-add-sub-to="${sec.id}">
                <span>+ Add Subsection</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderHeroHeader() {
    const theme = window.MARVEL_THEMES[state.themeId] || window.MARVEL_THEMES.ironman;
    const titleEl = $('pageTitle');
    const subEl = $('pageSubtitle');
    const crumbEl = $('breadcrumbPill');
    const dropHint = $('dropZoneHint');
    const globalLabel = $('globalDropTargetLabel');

    if (state.activeView === 'all') {
      titleEl.textContent = 'College Notes Vault';
      subEl.textContent = theme.quote;
      crumbEl.textContent = 'All Sections';
      dropHint.textContent = 'Files upload to your selected section — stored securely on your Python server';
      globalLabel.textContent = 'Choose a section or save directly to your first subject';
    } else if (state.activeView === 'pinned') {
      titleEl.textContent = 'Pinned & Starred Notes';
      subEl.textContent = 'Top-priority exam sheets, formulas, and revision favorites.';
      crumbEl.textContent = 'Pinned Archive';
      dropHint.textContent = 'Files upload to your selected section — stored securely on your Python server';
      globalLabel.textContent = 'Uploading to your first subject section';
    } else if (state.activeView === 'recent') {
      titleEl.textContent = 'Recently Added Notes';
      subEl.textContent = 'Everything uploaded or written over the last 7 days.';
      crumbEl.textContent = 'Recent Mission Log';
      dropHint.textContent = 'Files upload to your selected section — stored securely on your Python server';
      globalLabel.textContent = 'Uploading to your first subject section';
    } else if (state.activeView === 'section') {
      const sec = state.sections.find((s) => s.id === state.activeSectionId);
      titleEl.textContent = sec ? `${sec.emoji || ''} ${sec.name}` : 'Section';
      subEl.textContent = sec
        ? `${sec.code || 'College Subject'} ${sec.semester ? '• ' + sec.semester : ''} — Browse units and notes below.`
        : '';
      crumbEl.textContent = sec ? sec.name : 'Section';
      dropHint.textContent = sec ? `Dropping files here adds them directly into "${sec.name}"` : dropHint.textContent;
      globalLabel.textContent = sec ? `Uploading to "${sec.name}"` : globalLabel.textContent;
    } else if (state.activeView === 'subsection') {
      const sec = state.sections.find((s) => s.id === state.activeSectionId);
      const sub = state.subsections.find((s) => s.id === state.activeSubsectionId);
      titleEl.textContent = sub ? sub.name : 'Subsection';
      subEl.textContent = (sub && sub.description)
        ? sub.description
        : `Inside ${sec ? sec.name : 'subject'} — lecture notes & resources.`;
      crumbEl.textContent = sec && sub ? `${sec.name} / ${sub.name}` : 'Subsection';
      dropHint.textContent = sub ? `Dropping files here adds them straight to "${sub.name}"` : dropHint.textContent;
      globalLabel.textContent = sub ? `Uploading to "${sec?.name || ''} › ${sub.name}"` : globalLabel.textContent;
    }
  }

  function renderShelf() {
    const shelf = $('subsectionShelf');
    const title = $('shelfTitle');
    const desc = $('shelfDesc');
    const btn = $('shelfActionBtn');

    if (state.activeView === 'section' || state.activeView === 'subsection') {
      const sec = state.sections.find((s) => s.id === state.activeSectionId);
      if (!sec) {
        shelf.innerHTML = '';
        return;
      }
      const subs = state.subsections.filter((s) => s.sectionId === sec.id);
      title.textContent = `Subsections in ${sec.name}`;
      desc.textContent = 'Click any subsection to filter notes by unit or topic';
      btn.textContent = '+ New Subsection';
      btn.onclick = () => openSubsectionModal(null, sec.id);

      const addCardHtml = state.isAdmin ? `
        <div class="shelf-card shelf-card-add" id="shelfAddCardBtn">
          <div style="font-size:1.5rem;line-height:1;">+</div>
          <div class="shelf-card-name">Add Subsection</div>
          <span style="font-size:0.72rem;color:var(--text-muted)">Unit, Lab, PYQ, Slides...</span>
        </div>` : '';

      shelf.innerHTML = subs.map((sub, idx) => {
        const count = state.notes.filter((n) => n.subsectionId === sub.id).length;
        const active = state.activeView === 'subsection' && state.activeSubsectionId === sub.id;
        return `
          <div class="shelf-card${active ? ' active' : ''}" data-shelf-sub="${sub.id}" data-parent-sec="${sec.id}" style="animation-delay:${idx * 0.04}s">
            <div class="shelf-card-top">
              <div class="shelf-icon-box">📂</div>
              <span class="shelf-code-chip">${count} note${count === 1 ? '' : 's'}</span>
            </div>
            <div class="shelf-card-name">${escapeHtml(sub.name)}</div>
            <div class="shelf-card-meta">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(sub.description || 'Topic subsection')}</span>
            </div>
          </div>
        `;
      }).join('') + addCardHtml;

      shelf.querySelectorAll('[data-shelf-sub]').forEach((el) => {
        el.addEventListener('click', () => selectSubsection(el.dataset.parentSec, el.dataset.shelfSub));
      });
      const addCard = $('shelfAddCardBtn');
      if (addCard) addCard.addEventListener('click', () => openSubsectionModal(null, sec.id));
    } else {
      title.textContent = 'Subjects & Sections';
      desc.textContent = 'Jump into any college subject to view its subsections and notes';
      btn.textContent = '+ New Section';
      btn.onclick = () => openSectionModal();

      const addSecHtml = state.isAdmin ? `
        <div class="shelf-card shelf-card-add" id="shelfAddSecBtn">
          <div style="font-size:1.5rem;line-height:1;">+</div>
          <div class="shelf-card-name">Add New Subject</div>
          <span style="font-size:0.72rem;color:var(--text-muted)">Create a college section</span>
        </div>` : '';

      shelf.innerHTML = state.sections.map((sec, idx) => {
        const subCount = state.subsections.filter((s) => s.sectionId === sec.id).length;
        const noteCount = state.notes.filter((n) => n.sectionId === sec.id).length;
        return `
          <div class="shelf-card" data-shelf-sec="${sec.id}" style="animation-delay:${idx * 0.04}s">
            <div class="shelf-card-top">
              <div class="shelf-icon-box">${escapeHtml(sec.emoji || '📘')}</div>
              <span class="shelf-code-chip">${escapeHtml(sec.code || sec.semester || 'SUBJ')}</span>
            </div>
            <div class="shelf-card-name">${escapeHtml(sec.name)}</div>
            <div class="shelf-card-meta">
              <span>${subCount} subsection${subCount === 1 ? '' : 's'}</span>
              <span>${noteCount} note${noteCount === 1 ? '' : 's'}</span>
            </div>
          </div>
        `;
      }).join('') + addSecHtml;

      shelf.querySelectorAll('[data-shelf-sec]').forEach((el) => {
        el.addEventListener('click', () => selectSection(el.dataset.shelfSec));
      });
      const addSec = $('shelfAddSecBtn');
      if (addSec) addSec.addEventListener('click', () => openSectionModal());
    }
  }

  function getFilteredNotes() {
    let list = [...state.notes];

    if (state.activeView === 'pinned') {
      list = list.filter((n) => n.pinned);
    } else if (state.activeView === 'recent') {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      list = list.filter((n) => (n.createdAt || 0) >= weekAgo);
    } else if (state.activeView === 'section') {
      list = list.filter((n) => n.sectionId === state.activeSectionId);
    } else if (state.activeView === 'subsection') {
      list = list.filter((n) => n.subsectionId === state.activeSubsectionId);
    }

    if (state.filterType !== 'all') {
      if (state.filterType === 'doc') {
        list = list.filter((n) => n.type === 'doc' || n.type === 'code');
      } else {
        list = list.filter((n) => n.type === state.filterType);
      }
    }

    const q = state.searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((n) => {
        const sec = state.sections.find((s) => s.id === n.sectionId);
        const sub = state.subsections.find((s) => s.id === n.subsectionId);
        const hay = [
          n.title,
          n.description,
          n.fileName,
          n.body,
          ...(n.tags || []),
          sec?.name,
          sec?.code,
          sub?.name
        ].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
    }

    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (state.sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (state.sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
      if (state.sortBy === 'size') return (b.size || 0) - (a.size || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    return list;
  }

  function renderNotes() {
    const container = $('notesContainer');
    const empty = $('emptyState');
    const list = getFilteredNotes();

    container.className = `notes-container ${state.layout}-layout`;

    if (list.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      const hasFilters = Boolean(state.searchQuery.trim() || state.filterType !== 'all');
      $('emptyTitle').textContent = hasFilters
        ? 'No matching notes found'
        : 'No notes in this mission zone yet';
      $('emptyDesc').textContent = hasFilters
        ? 'Try clearing your search or switching the file type filter.'
        : (state.isAdmin
          ? 'Upload a PDF, image, lecture deck, or write a quick note to populate this subsection.'
          : 'The admin has not uploaded notes to this subsection yet.');
      $('emptyResetFiltersBtn').classList.toggle('hidden', !hasFilters);
      return;
    }

    empty.classList.add('hidden');

    container.innerHTML = list.map((note, idx) => {
      const badge = typeBadgeInfo(note);
      const sec = state.sections.find((s) => s.id === note.sectionId);
      const sub = state.subsections.find((s) => s.id === note.subsectionId);

      const actionButtons = `
        ${state.isAdmin ? `
        <button class="note-action-btn${note.pinned ? ' pinned' : ''}" data-pin="${note.id}" title="${note.pinned ? 'Unpin' : 'Pin'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="note-action-btn" data-edit="${note.id}" title="Edit / Move">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>` : (note.pinned ? `<span class="note-action-btn pinned" title="Pinned by admin" style="cursor:default;"><svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" stroke-linejoin="round"/></svg></span>` : '')}
        <button class="note-action-btn" data-download="${note.id}" title="Download">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        ${state.isAdmin ? `
        <button class="note-action-btn delete" data-delete="${note.id}" title="Delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>` : ''}
      `;

      let visualHtml = '';
      if (note.type === 'image' && note.hasFile) {
        visualHtml = `<div class="note-thumb"><img src="/api/notes/${encodeURIComponent(note.id)}/file" alt="${escapeHtml(note.title)}" loading="lazy"/></div>`;
      } else if (note.type === 'note' && note.body) {
        const cleanSnippet = note.body.replace(/[#>*`]/g, '').replace(/\s+/g, ' ').trim();
        visualHtml = `<div class="note-snippet">${escapeHtml(cleanSnippet)}</div>`;
      }

      const tagsHtml = (note.tags || []).length
        ? `<div class="note-tags">${note.tags.slice(0, 4).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('')}</div>`
        : '';

      return `
        <article class="note-card" data-open-note="${note.id}" style="animation-delay:${Math.min(idx * 0.04, 0.35)}s">
          <div class="note-card-top">
            <span class="file-type-chip ${badge.cls}">${badge.label}</span>
            <div class="note-quick-actions">${actionButtons}</div>
          </div>
          ${visualHtml}
          <div class="note-main-col">
            <h3 class="note-title">${escapeHtml(note.title)}</h3>
            ${note.description ? `<p class="note-desc">${escapeHtml(note.description)}</p>` : ''}
            <div class="note-path-row">
              <span class="path-chip">${escapeHtml(sec ? `${sec.emoji || ''} ${sec.name}` : 'General')}</span>
              ${sub ? `<span class="path-sep">›</span><span class="path-chip">${escapeHtml(sub.name)}</span>` : ''}
            </div>
            ${tagsHtml}
          </div>
          <div class="note-footer">
            <span>${formatBytes(note.size)}</span>
            <span>${formatDate(note.createdAt)}</span>
          </div>
          <div class="list-actions-slot">${actionButtons}</div>
        </article>
      `;
    }).join('');

    if (window.matchMedia('(hover: hover)').matches) {
      container.querySelectorAll('.note-card').forEach((card) => {
        card.addEventListener('mousemove', (e) => {
          const r = card.getBoundingClientRect();
          const x = e.clientX - r.left;
          const y = e.clientY - r.top;
          card.style.setProperty('--mx', `${x}px`);
          card.style.setProperty('--my', `${y}px`);
          if (state.layout === 'grid') {
            const rx = ((y / r.height) - 0.5) * -5;
            const ry = ((x / r.width) - 0.5) * 5;
            card.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`;
          }
        });
        card.addEventListener('mouseleave', () => {
          card.style.transform = '';
        });
      });
    }
  }

  function updateStorageBar() {
    const totalBytes = state.notes.reduce((sum, n) => sum + (n.size || 0), 0);
    const fileCount = state.notes.length;
    $('storageUsedText').textContent = formatBytes(totalBytes);
    $('storageCountMeta').textContent = `${fileCount} note${fileCount === 1 ? '' : 's'} on server`;
    const pct = Math.min(100, Math.max(fileCount ? 4 : 0, (totalBytes / (50 * 1024 * 1024)) * 100));
    $('storageBarFill').style.width = `${pct}%`;
  }

  /* ---------------------------------------------------------
     NAVIGATION
     --------------------------------------------------------- */
  function selectView(view) {
    state.activeView = view;
    state.activeSectionId = null;
    state.activeSubsectionId = null;
    closeMobileSidebar();
    renderAll();
  }

  function selectSection(sectionId) {
    state.activeView = 'section';
    state.activeSectionId = sectionId;
    state.activeSubsectionId = null;
    state.expandedSections.add(sectionId);
    closeMobileSidebar();
    renderAll();
  }

  function selectSubsection(sectionId, subsectionId) {
    state.activeView = 'subsection';
    state.activeSectionId = sectionId;
    state.activeSubsectionId = subsectionId;
    state.expandedSections.add(sectionId);
    closeMobileSidebar();
    renderAll();
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarBackdrop').classList.remove('open');
  }

  /* ---------------------------------------------------------
     MODALS
     --------------------------------------------------------- */
  function openModal(id) {
    const m = $(id);
    m.classList.remove('hidden');
    m.setAttribute('aria-hidden', 'false');
  }

  function closeModal(id) {
    const m = $(id);
    m.classList.add('hidden');
    m.setAttribute('aria-hidden', 'true');
  }

  function openConfirm(title, message, okLabel, callback) {
    $('confirmTitle').textContent = title;
    $('confirmMessage').textContent = message;
    $('confirmOkBtn').textContent = okLabel || 'Delete';
    state.confirmCallback = callback;
    openModal('confirmModal');
  }

  function openAdminLoginModal() {
    $('adminLoginError').classList.add('hidden');
    $('adminLoginError').textContent = '';
    $('adminPasswordInput').value = '';
    openModal('adminLoginModal');
    setTimeout(() => $('adminUsernameInput').focus(), 80);
  }

  function openChangePasswordModal() {
    if (!requireAdminUI()) return;
    $('changePwError').classList.add('hidden');
    $('changePwError').textContent = '';
    $('changePasswordForm').reset();
    openModal('changePasswordModal');
    setTimeout(() => $('currentPwInput').focus(), 80);
  }

  function populateSectionOptions(selectEl, selectedId) {
    if (state.sections.length === 0) {
      selectEl.innerHTML = `<option value="">(Create a section first)</option>`;
      return;
    }
    selectEl.innerHTML = state.sections.map((s) =>
      `<option value="${s.id}"${s.id === selectedId ? ' selected' : ''}>${escapeHtml(s.emoji || '📘')} ${escapeHtml(s.name)}</option>`
    ).join('');
  }

  function populateSubsectionOptions(selectEl, sectionId, selectedSubId) {
    const subs = state.subsections.filter((s) => s.sectionId === sectionId);
    selectEl.innerHTML = `<option value="">— No subsection (General) —</option>` +
      subs.map((s) => `<option value="${s.id}"${s.id === selectedSubId ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
  }

  function renderEmojiPicker(selectedEmoji) {
    const picker = $('emojiPicker');
    picker.innerHTML = EMOJIS.map((e) =>
      `<button type="button" class="emoji-btn${e === selectedEmoji ? ' active' : ''}" data-emoji="${e}">${e}</button>`
    ).join('');
    $('sectionEmojiInput').value = selectedEmoji;
    picker.querySelectorAll('.emoji-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('sectionEmojiInput').value = btn.dataset.emoji;
        picker.querySelectorAll('.emoji-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  }

  function openSectionModal(editId = null) {
    if (!requireAdminUI()) return;
    const sec = editId ? state.sections.find((s) => s.id === editId) : null;
    $('sectionModalTitle').textContent = sec ? 'Edit Section' : 'Create Subject Section';
    $('sectionSubmitLabel').textContent = sec ? 'Save Changes' : 'Create Section';
    $('sectionEditId').value = sec ? sec.id : '';
    $('sectionNameInput').value = sec ? sec.name : '';
    $('sectionCodeInput').value = sec ? (sec.code || '') : '';
    $('sectionSemesterInput').value = sec ? (sec.semester || '') : '';
    renderEmojiPicker(sec ? (sec.emoji || '⚡') : '⚡');
    openModal('sectionModal');
    setTimeout(() => $('sectionNameInput').focus(), 80);
  }

  function openSubsectionModal(editId = null, defaultParentId = null) {
    if (!requireAdminUI()) return;
    if (state.sections.length === 0) {
      showToast('Create a subject section first!', true);
      openSectionModal();
      return;
    }
    const sub = editId ? state.subsections.find((s) => s.id === editId) : null;
    const parentId = sub ? sub.sectionId : (defaultParentId || state.activeSectionId || state.sections[0].id);

    $('subsectionModalTitle').textContent = sub ? 'Edit Subsection' : 'Create Subsection';
    $('subsectionSubmitLabel').textContent = sub ? 'Save Changes' : 'Create Subsection';
    $('subsectionEditId').value = sub ? sub.id : '';
    populateSectionOptions($('subsectionParentSelect'), parentId);
    $('subsectionNameInput').value = sub ? sub.name : '';
    $('subsectionDescInput').value = sub ? (sub.description || '') : '';
    openModal('subsectionModal');
    setTimeout(() => $('subsectionNameInput').focus(), 80);
  }

  function switchUploadTab(tabId) {
    state.activeUploadTab = tabId;
    document.querySelectorAll('.modal-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === tabId);
    });
    $('uploadTitleLabel').textContent = tabId === 'noteTab' ? 'Note Title *' : 'Title (optional for multi-file)';
  }

  function openUploadModal(tab = 'fileTab', prefillFiles = []) {
    if (!requireAdminUI()) return;
    if (state.sections.length === 0) {
      showToast('Create a subject section first!', true);
      openSectionModal();
      return;
    }
    const secId = state.activeSectionId || state.sections[0].id;
    const subId = state.activeSubsectionId || '';
    populateSectionOptions($('uploadSectionSelect'), secId);
    populateSubsectionOptions($('uploadSubsectionSelect'), secId, subId);

    $('uploadTitleInput').value = '';
    $('uploadTagsInput').value = '';
    $('uploadDescInput').value = '';
    $('noteBodyInput').value = '';
    $('uploadProgressWrap').classList.add('hidden');
    state.selectedFiles = Array.from(prefillFiles || []);
    renderSelectedFiles();
    switchUploadTab(tab);
    openModal('uploadModal');
  }

  function renderSelectedFiles() {
    const list = $('selectedFilesList');
    if (state.selectedFiles.length === 0) {
      list.innerHTML = '';
      return;
    }
    list.innerHTML = state.selectedFiles.map((f, i) => `
      <div class="selected-file-row">
        <span class="selected-file-name">${escapeHtml(f.name)}</span>
        <span class="selected-file-size">${formatBytes(f.size)}</span>
        <button type="button" class="tiny-icon-btn danger" data-remove-file="${i}" title="Remove">&times;</button>
      </div>
    `).join('');

    list.querySelectorAll('[data-remove-file]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedFiles.splice(Number(btn.dataset.removeFile), 1);
        renderSelectedFiles();
      });
    });
  }

  async function quickUploadFiles(files) {
    if (!requireAdminUI()) return;
    const fileArr = Array.from(files || []);
    if (!fileArr.length) return;
    if (state.sections.length === 0) {
      showToast('Create a subject section first before uploading!', true);
      openSectionModal();
      return;
    }
    const sectionId = state.activeSectionId || state.sections[0].id;
    const subsectionId = state.activeSubsectionId || '';

    const fd = new FormData();
    fd.append('sectionId', sectionId);
    fd.append('subsectionId', subsectionId);
    for (const f of fileArr) fd.append('files', f);

    try {
      await apiFetch('/api/notes/upload', { method: 'POST', body: fd });
      await loadAllData();
      showToast(`Uploaded ${fileArr.length} file${fileArr.length === 1 ? '' : 's'} to server!`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  /* ---------------------------------------------------------
     PREVIEW & DOWNLOAD
     --------------------------------------------------------- */
  async function openPreview(noteId) {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;

    state.previewNoteId = note.id;

    const sec = state.sections.find((s) => s.id === note.sectionId);
    const sub = state.subsections.find((s) => s.id === note.subsectionId);
    const badge = typeBadgeInfo(note);

    $('previewTypeBadge').textContent = badge.label;
    $('previewTypeBadge').className = `file-type-chip ${badge.cls}`;
    $('previewTitle').textContent = note.title;
    $('previewMeta').textContent = `${sec ? sec.name : 'General'}${sub ? ' › ' + sub.name : ''} • ${formatBytes(note.size)} • ${formatDate(note.createdAt)}`;
    $('previewPinBtn').classList.toggle('pinned-active', Boolean(note.pinned));

    $('previewTags').innerHTML = (note.tags || []).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('');
    $('previewTags').classList.toggle('hidden', !(note.tags && note.tags.length));
    $('previewDesc').textContent = note.description || '';
    $('previewDesc').classList.toggle('hidden', !note.description);

    const bodyEl = $('previewBody');
    $('previewBackdrop').classList.remove('hidden');
    $('previewDrawer').classList.remove('hidden');

    if (note.type === 'note' && !note.hasFile) {
      bodyEl.innerHTML = `<div class="preview-markdown">${renderMarkdown(note.body || '')}</div>`;
      return;
    }

    if (!note.hasFile) {
      bodyEl.innerHTML = `
        <div class="preview-unsupported">
          <h3>File data unavailable</h3>
          <p style="color:var(--text-muted);font-size:0.84rem;">No binary attachment is linked to this note.</p>
        </div>`;
      return;
    }

    const fileUrl = `/api/notes/${encodeURIComponent(note.id)}/file`;

    if (note.type === 'pdf') {
      bodyEl.innerHTML = `<iframe class="preview-pdf-frame" src="${fileUrl}" title="${escapeHtml(note.title)}"></iframe>`;
    } else if (note.type === 'image') {
      bodyEl.innerHTML = `<div class="preview-image-wrap"><img src="${fileUrl}" alt="${escapeHtml(note.title)}" /></div>`;
    } else if (note.type === 'note') {
      bodyEl.innerHTML = `<div class="preview-markdown">${renderMarkdown(note.body || '')}</div>`;
    } else if (note.type === 'code') {
      if (note.body) {
        bodyEl.innerHTML = `<pre class="preview-code-box">${escapeHtml(note.body)}</pre>`;
      } else {
        bodyEl.innerHTML = `<div style="padding:30px;text-align:center;color:var(--text-muted)">Loading file content...</div>`;
        try {
          const resp = await fetch(`${fileUrl}?download=1`, { credentials: 'same-origin' });
          const txt = await resp.text();
          bodyEl.innerHTML = `<pre class="preview-code-box">${escapeHtml(txt)}</pre>`;
        } catch (_) {
          bodyEl.innerHTML = `<div class="preview-unsupported">Could not preview this file. Try downloading it.</div>`;
        }
      }
    } else {
      bodyEl.innerHTML = `
        <div class="preview-unsupported">
          <div style="font-size:2.4rem;margin-bottom:8px;">📄</div>
          <h3 style="margin:0 0 6px;">${escapeHtml(note.fileName)}</h3>
          <p style="color:var(--text-muted);font-size:0.84rem;margin:0 0 18px;">
            Preview isn't available directly for <strong>${escapeHtml(getExt(note.fileName).toUpperCase() || 'this')}</strong> files. Click below to download.
          </p>
          <button class="btn-hero" id="previewInlineDownloadBtn">
            <span class="btn-shine"></span>
            <span>Download File (${formatBytes(note.size)})</span>
          </button>
        </div>`;
      $('previewInlineDownloadBtn').addEventListener('click', () => downloadNote(note.id));
    }
  }

  function closePreview() {
    state.previewNoteId = null;
    $('previewBackdrop').classList.add('hidden');
    $('previewDrawer').classList.add('hidden');
  }

  function downloadNote(noteId) {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;
    const url = `/api/notes/${encodeURIComponent(note.id)}/file?download=1`;
    const a = document.createElement('a');
    a.href = url;
    a.download = note.fileName || `${note.title}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloading "${note.fileName || note.title}"`);
  }

  /* ---------------------------------------------------------
     ADMIN CRUD ACTIONS
     --------------------------------------------------------- */
  async function togglePin(noteId) {
    if (!requireAdminUI()) return;
    try {
      const res = await apiFetch(`/api/notes/${encodeURIComponent(noteId)}/pin`, { method: 'PATCH' });
      const note = state.notes.find((n) => n.id === noteId);
      if (note) note.pinned = res.pinned;
      if (state.previewNoteId === noteId) {
        $('previewPinBtn').classList.toggle('pinned-active', res.pinned);
      }
      renderAll();
      showToast(res.pinned ? 'Pinned to favorites' : 'Unpinned note');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function openEditNoteModal(noteId) {
    if (!requireAdminUI()) return;
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;
    $('editNoteId').value = note.id;
    $('editNoteTitleInput').value = note.title || '';
    $('editNoteTagsInput').value = (note.tags || []).join(', ');
    $('editNoteDescInput').value = note.description || '';
    populateSectionOptions($('editNoteSectionSelect'), note.sectionId);
    populateSubsectionOptions($('editNoteSubsectionSelect'), note.sectionId, note.subsectionId || '');

    const isWritten = note.type === 'note' && !note.hasFile;
    $('editNoteBodyField').classList.toggle('hidden', !isWritten);
    $('editNoteBodyInput').value = isWritten ? (note.body || '') : '';
    openModal('editNoteModal');
  }

  function deleteNoteWithConfirm(noteId) {
    if (!requireAdminUI()) return;
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;
    openConfirm(
      'Delete Note',
      `Are you sure you want to permanently delete "${note.title}" from the server?`,
      'Delete Note',
      async () => {
        try {
          await apiFetch(`/api/notes/${encodeURIComponent(note.id)}`, { method: 'DELETE' });
          state.notes = state.notes.filter((n) => n.id !== note.id);
          if (state.previewNoteId === note.id) closePreview();
          renderAll();
          showToast('Note deleted');
        } catch (err) {
          showToast(err.message, true);
        }
      }
    );
  }

  function deleteSectionWithConfirm(sectionId) {
    if (!requireAdminUI()) return;
    const sec = state.sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const subCount = state.subsections.filter((s) => s.sectionId === sectionId).length;
    const noteCount = state.notes.filter((n) => n.sectionId === sectionId).length;
    openConfirm(
      'Delete Subject Section',
      `Delete "${sec.name}" along with ${subCount} subsection${subCount === 1 ? '' : 's'} and ${noteCount} note${noteCount === 1 ? '' : 's'}?`,
      'Delete Everything',
      async () => {
        try {
          await apiFetch(`/api/sections/${encodeURIComponent(sectionId)}`, { method: 'DELETE' });
          state.expandedSections.delete(sectionId);
          await loadAllData();
          if (state.activeSectionId === sectionId) selectView('all');
          showToast(`Deleted "${sec.name}"`);
        } catch (err) {
          showToast(err.message, true);
        }
      }
    );
  }

  function deleteSubsectionWithConfirm(subId) {
    if (!requireAdminUI()) return;
    const sub = state.subsections.find((s) => s.id === subId);
    if (!sub) return;
    const noteCount = state.notes.filter((n) => n.subsectionId === subId).length;
    openConfirm(
      'Delete Subsection',
      `Delete subsection "${sub.name}"? (${noteCount} note${noteCount === 1 ? '' : 's'} inside will remain under the parent subject's General area.)`,
      'Delete Subsection',
      async () => {
        try {
          await apiFetch(`/api/subsections/${encodeURIComponent(subId)}`, { method: 'DELETE' });
          await loadAllData();
          if (state.activeSubsectionId === subId) selectSection(sub.sectionId);
          showToast(`Deleted subsection "${sub.name}"`);
        } catch (err) {
          showToast(err.message, true);
        }
      }
    );
  }

  /* ---------------------------------------------------------
     EVENT BINDINGS
     --------------------------------------------------------- */
  function bindEvents() {
    // Sidebar nav views
    $('brandHomeBtn').addEventListener('click', () => selectView('all'));
    $('navAll').addEventListener('click', () => selectView('all'));
    $('navPinned').addEventListener('click', () => selectView('pinned'));
    $('navRecent').addEventListener('click', () => selectView('recent'));

    // Mobile sidebar
    $('openSidebarBtn').addEventListener('click', () => {
      $('sidebar').classList.add('open');
      $('sidebarBackdrop').classList.add('open');
    });
    $('closeSidebarBtn').addEventListener('click', closeMobileSidebar);
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    // Admin login & menu controls
    $('openAdminLoginBtn').addEventListener('click', openAdminLoginModal);
    $('heroAdminPromptBtn').addEventListener('click', openAdminLoginModal);

    $('adminMenuToggle').addEventListener('click', (e) => {
      e.stopPropagation();
      $('adminDropdown').classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      const dd = $('adminDropdown');
      if (!dd.classList.contains('hidden') && !dd.contains(e.target) && !e.target.closest('#adminMenuToggle')) {
        dd.classList.add('hidden');
      }
    });

    $('adminChangePwBtn').addEventListener('click', () => {
      $('adminDropdown').classList.add('hidden');
      openChangePasswordModal();
    });
    $('adminBackupItemBtn').addEventListener('click', () => {
      $('adminDropdown').classList.add('hidden');
      openModal('backupModal');
    });
    $('adminLogoutBtn').addEventListener('click', async () => {
      $('adminDropdown').classList.add('hidden');
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
        setAdminState(false, null);
        showToast('Logged out — switched to Student Read-Only mode');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Show/hide login password
    $('toggleLoginPwBtn').addEventListener('click', () => {
      const inp = $('adminPasswordInput');
      const isPw = inp.type === 'password';
      inp.type = isPw ? 'text' : 'password';
      $('toggleLoginPwBtn').textContent = isPw ? 'Hide' : 'Show';
    });

    // Submit Admin Login
    $('adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('adminLoginError');
      const btn = $('adminLoginSubmitBtn');
      errBox.classList.add('hidden');
      btn.disabled = true;

      try {
        const username = $('adminUsernameInput').value.trim();
        const password = $('adminPasswordInput').value;
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          json: { username, password }
        });
        setAdminState(res.authenticated, res.username);
        closeModal('adminLoginModal');
        showToast(`Welcome back, ${res.username}! Admin mode unlocked`);
      } catch (err) {
        errBox.textContent = err.message || 'Login failed.';
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });

    // Submit Change Password
    $('changePasswordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('changePwError');
      errBox.classList.add('hidden');

      const currentPassword = $('currentPwInput').value;
      const newPassword = $('newPwInput').value;
      const confirmPw = $('confirmNewPwInput').value;

      if (newPassword !== confirmPw) {
        errBox.textContent = 'New passwords do not match.';
        errBox.classList.remove('hidden');
        return;
      }

      try {
        const res = await apiFetch('/api/auth/change-password', {
          method: 'POST',
          json: { currentPassword, newPassword }
        });
        closeModal('changePasswordModal');
        showToast(res.message || 'Password updated');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    // Admin primary CTAs
    $('sidebarUploadBtn').addEventListener('click', () => openUploadModal('fileTab'));
    $('heroUploadBtn').addEventListener('click', () => openUploadModal('fileTab'));
    $('emptyUploadBtn').addEventListener('click', () => openUploadModal('fileTab'));
    $('heroQuickNoteBtn').addEventListener('click', () => openUploadModal('noteTab'));
    $('heroAddSubsectionBtn').addEventListener('click', () => openSubsectionModal());
    $('addSectionBtn').addEventListener('click', () => openSectionModal());
    $('backupBtn').addEventListener('click', () => requireAdminUI() && openModal('backupModal'));

    // Theme dock toggle
    $('themeDrawerToggle').addEventListener('click', (e) => {
      e.stopPropagation();
      $('themeDock').classList.toggle('hidden');
    });
    $('closeThemeDockBtn').addEventListener('click', () => $('themeDock').classList.add('hidden'));
    document.addEventListener('click', (e) => {
      const dock = $('themeDock');
      if (!dock.classList.contains('hidden') && !dock.contains(e.target) && !e.target.closest('#themeDrawerToggle')) {
        dock.classList.add('hidden');
      }
    });

    // Particle effects toggle
    $('toggleParticlesBtn').addEventListener('click', () => {
      particleEngine.setEnabled(!particleEngine.enabled);
      showToast(particleEngine.enabled ? 'Animations enabled' : 'Background particles paused');
    });

    // Search
    const searchInput = $('searchInput');
    const clearSearchBtn = $('clearSearchBtn');
    searchInput.addEventListener('input', () => {
      state.searchQuery = searchInput.value;
      clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
      renderNotes();
    });
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      clearSearchBtn.classList.add('hidden');
      renderNotes();
      searchInput.focus();
    });

    // Filter pills
    $('filterPills').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill');
      if (!pill) return;
      state.filterType = pill.dataset.type;
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
      renderNotes();
    });

    // Sort & Layout
    $('sortSelect').addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderNotes();
    });
    $('gridViewBtn').addEventListener('click', () => {
      state.layout = 'grid';
      $('gridViewBtn').classList.add('active');
      $('listViewBtn').classList.remove('active');
      renderNotes();
    });
    $('listViewBtn').addEventListener('click', () => {
      state.layout = 'list';
      $('listViewBtn').classList.add('active');
      $('gridViewBtn').classList.remove('active');
      renderNotes();
    });
    $('emptyResetFiltersBtn').addEventListener('click', () => {
      state.searchQuery = '';
      state.filterType = 'all';
      searchInput.value = '';
      clearSearchBtn.classList.add('hidden');
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p.dataset.type === 'all'));
      renderNotes();
    });

    // Sidebar Tree delegation
    $('sectionsTree').addEventListener('click', (e) => {
      const addSubBtn = e.target.closest('[data-add-sub-to]');
      if (addSubBtn) { e.stopPropagation(); openSubsectionModal(null, addSubBtn.dataset.addSubTo); return; }

      const editSecBtn = e.target.closest('[data-edit-sec]');
      if (editSecBtn) { e.stopPropagation(); openSectionModal(editSecBtn.dataset.editSec); return; }

      const delSecBtn = e.target.closest('[data-delete-sec]');
      if (delSecBtn) { e.stopPropagation(); deleteSectionWithConfirm(delSecBtn.dataset.deleteSec); return; }

      const editSubBtn = e.target.closest('[data-edit-sub]');
      if (editSubBtn) { e.stopPropagation(); openSubsectionModal(editSubBtn.dataset.editSub); return; }

      const delSubBtn = e.target.closest('[data-delete-sub]');
      if (delSubBtn) { e.stopPropagation(); deleteSubsectionWithConfirm(delSubBtn.dataset.deleteSub); return; }

      const toggleBtn = e.target.closest('[data-toggle-sec]');
      if (toggleBtn) {
        e.stopPropagation();
        const id = toggleBtn.dataset.toggleSec;
        if (state.expandedSections.has(id)) state.expandedSections.delete(id);
        else state.expandedSections.add(id);
        renderSidebarTree();
        return;
      }

      const subRow = e.target.closest('[data-select-sub]');
      if (subRow) {
        selectSubsection(subRow.dataset.parentSec, subRow.dataset.selectSub);
        return;
      }

      const secRow = e.target.closest('[data-select-sec]');
      if (secRow) selectSection(secRow.dataset.selectSec);
    });

    // Notes Container delegation
    $('notesContainer').addEventListener('click', (e) => {
      const pinBtn = e.target.closest('[data-pin]');
      if (pinBtn) { e.stopPropagation(); togglePin(pinBtn.dataset.pin); return; }

      const editBtn = e.target.closest('[data-edit]');
      if (editBtn) { e.stopPropagation(); openEditNoteModal(editBtn.dataset.edit); return; }

      const dlBtn = e.target.closest('[data-download]');
      if (dlBtn) { e.stopPropagation(); downloadNote(dlBtn.dataset.download); return; }

      const delBtn = e.target.closest('[data-delete]');
      if (delBtn) { e.stopPropagation(); deleteNoteWithConfirm(delBtn.dataset.delete); return; }

      const card = e.target.closest('[data-open-note]');
      if (card) openPreview(card.dataset.openNote);
    });

    // Preview drawer buttons
    $('closePreviewBtn').addEventListener('click', closePreview);
    $('previewBackdrop').addEventListener('click', closePreview);
    $('previewPinBtn').addEventListener('click', () => state.previewNoteId && togglePin(state.previewNoteId));
    $('previewEditBtn').addEventListener('click', () => state.previewNoteId && openEditNoteModal(state.previewNoteId));
    $('previewDownloadBtn').addEventListener('click', () => state.previewNoteId && downloadNote(state.previewNoteId));
    $('previewDeleteBtn').addEventListener('click', () => state.previewNoteId && deleteNoteWithConfirm(state.previewNoteId));

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    // Confirm modal button
    $('confirmOkBtn').addEventListener('click', async () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeModal('confirmModal');
      if (cb) await cb();
    });

    // Upload Modal tabs & dropzone
    document.querySelectorAll('.modal-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchUploadTab(btn.dataset.tab));
    });
    $('uploadSectionSelect').addEventListener('change', (e) => {
      populateSubsectionOptions($('uploadSubsectionSelect'), e.target.value, '');
    });
    $('editNoteSectionSelect').addEventListener('change', (e) => {
      populateSubsectionOptions($('editNoteSubsectionSelect'), e.target.value, '');
    });

    const modalDz = $('modalDropzone');
    const fileInput = $('fileInput');
    modalDz.addEventListener('click', () => fileInput.click());
    modalDz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });
    fileInput.addEventListener('change', () => {
      state.selectedFiles.push(...Array.from(fileInput.files || []));
      fileInput.value = '';
      renderSelectedFiles();
    });
    ['dragenter', 'dragover'].forEach((ev) => {
      modalDz.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); modalDz.classList.add('drag-over'); });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      modalDz.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); modalDz.classList.remove('drag-over'); });
    });
    modalDz.addEventListener('drop', (e) => {
      const files = Array.from(e.dataTransfer.files || []);
      state.selectedFiles.push(...files);
      renderSelectedFiles();
    });

    // Inline Drop Zone (Admin only)
    const inlineDz = $('inlineDropZone');
    inlineDz.addEventListener('click', () => openUploadModal('fileTab'));
    ['dragenter', 'dragover'].forEach((ev) => {
      inlineDz.addEventListener(ev, (e) => {
        if (!state.isAdmin) return;
        e.preventDefault();
        e.stopPropagation();
        inlineDz.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      inlineDz.addEventListener(ev, (e) => {
        e.preventDefault();
        e.stopPropagation();
        inlineDz.classList.remove('drag-over');
      });
    });
    inlineDz.addEventListener('drop', async (e) => {
      if (state.isAdmin && e.dataTransfer.files && e.dataTransfer.files.length) {
        await quickUploadFiles(e.dataTransfer.files);
      }
    });

    // Global drag-and-drop overlay (Admin only)
    let dragCounter = 0;
    const overlay = $('globalDropOverlay');
    window.addEventListener('dragenter', (e) => {
      if (!state.isAdmin) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      if (!$('uploadModal').classList.contains('hidden')) return;
      dragCounter++;
      overlay.classList.add('active');
    });
    window.addEventListener('dragleave', () => {
      if (!state.isAdmin) return;
      if (!$('uploadModal').classList.contains('hidden')) return;
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) overlay.classList.remove('active');
    });
    window.addEventListener('dragover', (e) => {
      if (state.isAdmin) e.preventDefault();
    });
    window.addEventListener('drop', async (e) => {
      if (!state.isAdmin) return;
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('active');
      if (!$('uploadModal').classList.contains('hidden')) return;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await quickUploadFiles(e.dataTransfer.files);
      }
    });

    // Submit Upload / Quick Note Form
    $('uploadForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!requireAdminUI()) return;

      const sectionId = $('uploadSectionSelect').value;
      const subsectionId = $('uploadSubsectionSelect').value || '';
      const title = $('uploadTitleInput').value.trim();
      const description = $('uploadDescInput').value.trim();
      const tags = $('uploadTagsInput').value.trim();

      if (!sectionId) {
        showToast('Please select a subject section', true);
        return;
      }

      try {
        if (state.activeUploadTab === 'noteTab') {
          const body = $('noteBodyInput').value.trim();
          if (!title) { showToast('Please enter a note title', true); return; }
          if (!body) { showToast('Please write some note content', true); return; }

          await apiFetch('/api/notes/text', {
            method: 'POST',
            json: { sectionId, subsectionId, title, description, tags, body }
          });
          closeModal('uploadModal');
          await loadAllData();
          showToast('Quick note saved to server');
        } else {
          if (state.selectedFiles.length === 0) {
            showToast('Please choose at least one file to upload', true);
            return;
          }
          const progWrap = $('uploadProgressWrap');
          const progFill = $('uploadProgressFill');
          const progText = $('uploadProgressText');
          progWrap.classList.remove('hidden');
          progFill.style.width = '45%';
          progText.textContent = `Uploading ${state.selectedFiles.length} file(s) to server...`;

          const fd = new FormData();
          fd.append('sectionId', sectionId);
          fd.append('subsectionId', subsectionId);
          fd.append('title', title);
          fd.append('description', description);
          fd.append('tags', tags);
          for (const f of state.selectedFiles) fd.append('files', f);

          await apiFetch('/api/notes/upload', { method: 'POST', body: fd });
          progFill.style.width = '100%';
          const count = state.selectedFiles.length;
          state.selectedFiles = [];
          closeModal('uploadModal');
          await loadAllData();
          showToast(`Uploaded ${count} file${count === 1 ? '' : 's'}!`);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Submit Section Form
    $('sectionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!requireAdminUI()) return;
      const editId = $('sectionEditId').value;
      const payload = {
        name: $('sectionNameInput').value.trim(),
        code: $('sectionCodeInput').value.trim(),
        semester: $('sectionSemesterInput').value.trim(),
        emoji: $('sectionEmojiInput').value || '📘'
      };
      if (!payload.name) return;

      try {
        if (editId) {
          await apiFetch(`/api/sections/${encodeURIComponent(editId)}`, { method: 'PUT', json: payload });
          showToast(`Updated "${payload.name}"`);
        } else {
          const created = await apiFetch('/api/sections', { method: 'POST', json: payload });
          state.expandedSections.add(created.id);
          state.activeView = 'section';
          state.activeSectionId = created.id;
          state.activeSubsectionId = null;
          showToast(`Created section "${payload.name}"`);
        }
        closeModal('sectionModal');
        await loadAllData();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Submit Subsection Form
    $('subsectionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!requireAdminUI()) return;
      const editId = $('subsectionEditId').value;
      const payload = {
        sectionId: $('subsectionParentSelect').value,
        name: $('subsectionNameInput').value.trim(),
        description: $('subsectionDescInput').value.trim()
      };
      if (!payload.sectionId || !payload.name) return;

      try {
        if (editId) {
          await apiFetch(`/api/subsections/${encodeURIComponent(editId)}`, { method: 'PUT', json: payload });
          showToast(`Updated subsection "${payload.name}"`);
        } else {
          const created = await apiFetch('/api/subsections', { method: 'POST', json: payload });
          state.expandedSections.add(payload.sectionId);
          state.activeView = 'subsection';
          state.activeSectionId = payload.sectionId;
          state.activeSubsectionId = created.id;
          showToast(`Created subsection "${payload.name}"`);
        }
        closeModal('subsectionModal');
        await loadAllData();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Submit Edit Note Form
    $('editNoteForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!requireAdminUI()) return;
      const id = $('editNoteId').value;
      const note = state.notes.find((n) => n.id === id);
      if (!note) return;

      const payload = {
        title: $('editNoteTitleInput').value.trim() || note.title,
        sectionId: $('editNoteSectionSelect').value,
        subsectionId: $('editNoteSubsectionSelect').value || '',
        tags: $('editNoteTagsInput').value,
        description: $('editNoteDescInput').value.trim()
      };
      if (note.type === 'note' && !note.hasFile) {
        payload.body = $('editNoteBodyInput').value;
      }

      try {
        await apiFetch(`/api/notes/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
        closeModal('editNoteModal');
        await loadAllData();
        if (state.previewNoteId === id) openPreview(id);
        showToast('Note updated');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Backup & Wipe (Admin Only)
    $('exportBackupBtn').addEventListener('click', () => {
      if (!requireAdminUI()) return;
      window.location.href = '/api/backup/export';
      showToast('Exporting backup JSON...');
    });
    $('importBackupBtn').addEventListener('click', () => requireAdminUI() && $('importBackupInput').click());
    $('importBackupInput').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const text = await f.text();
        const data = JSON.parse(text);
        await apiFetch('/api/backup/import', { method: 'POST', json: data });
        closeModal('backupModal');
        await loadAllData();
        showToast('Backup imported to server!');
      } catch (err) {
        showToast(err.message || 'Could not import backup JSON', true);
      }
    });
    $('wipeVaultBtn').addEventListener('click', () => {
      if (!requireAdminUI()) return;
      openConfirm(
        'Clear Entire Vault',
        'This permanently deletes ALL sections, subsections, uploaded files, and notes from the Python server. Continue?',
        'Yes, Clear Vault',
        async () => {
          try {
            await apiFetch('/api/vault/clear', { method: 'POST' });
            state.activeView = 'all';
            state.activeSectionId = null;
            state.activeSubsectionId = null;
            closePreview();
            closeModal('backupModal');
            await loadAllData();
            showToast('Vault cleared');
          } catch (err) {
            showToast(err.message, true);
          }
        }
      );
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key.toLowerCase() === 'u' && !inInput && !e.ctrlKey && !e.metaKey && state.isAdmin) {
        openUploadModal('fileTab');
      } else if (e.key === 'Escape') {
        $('themeDock').classList.add('hidden');
        $('adminDropdown').classList.add('hidden');
        if (!$('confirmModal').classList.contains('hidden')) closeModal('confirmModal');
        else if (!$('adminLoginModal').classList.contains('hidden')) closeModal('adminLoginModal');
        else if (!$('changePasswordModal').classList.contains('hidden')) closeModal('changePasswordModal');
        else if (!$('editNoteModal').classList.contains('hidden')) closeModal('editNoteModal');
        else if (!$('uploadModal').classList.contains('hidden')) closeModal('uploadModal');
        else if (!$('sectionModal').classList.contains('hidden')) closeModal('sectionModal');
        else if (!$('subsectionModal').classList.contains('hidden')) closeModal('subsectionModal');
        else if (!$('backupModal').classList.contains('hidden')) closeModal('backupModal');
        else if (!$('previewDrawer').classList.contains('hidden')) closePreview();
      }
    });
  }

  /* ---------------------------------------------------------
     INIT
     --------------------------------------------------------- */
  renderThemeSelectors();
  applyTheme(state.themeId);
  bindEvents();
  initSessionAndData();
})();
