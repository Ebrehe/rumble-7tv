// ==UserScript==
// @name         Rumble 7TV Emojileri (bondbugunhangikarida)
// @namespace    rumble-7tv
// @version      1.6.0
// @description  Rumble canlı sohbetinde bondbugunhangikarida kanalının 7TV emojilerini gösterir. Panel, otomatik tamamlama, Twitch tarzı tiyatro modu, düşük gecikme, yanıtlama ve silinen mesajları gösterme içerir.
// @match        https://rumble.com/*
// @homepageURL  https://github.com/Ebrehe/rumble-7tv
// @updateURL    https://raw.githubusercontent.com/Ebrehe/rumble-7tv/main/rumble-7tv.user.js
// @downloadURL  https://raw.githubusercontent.com/Ebrehe/rumble-7tv/main/rumble-7tv.user.js
// @grant        none
// @noframes
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ---- Ayarlar ----
  const TWITCH_ID = '1494250440'; // twitch.tv/bondbugunhangikarida
  const EMOTE_HEIGHT = 28;       // sohbetteki emoji yüksekliği (px)
  const REFRESH_MINUTES = 5;     // emoji listesini yenileme aralığı
  const MAX_SUGGESTIONS = 8;

  if (window.__rumble7tv) return;
  window.__rumble7tv = true;

  const CACHE_KEY = 'rumble7tv:' + TWITCH_ID;
  const MESSAGE = '.js-chat-message, .chat-history--message, .chat-history--rant-text';
  const INPUT = '#chat-message-text-input';

  /** @type {Map<string, {name: string, id: string, ratio: number, zeroWidth: boolean}>} */
  let emotes = new Map();

  // ---- Emoji listesi ----
  function setEmotes(list) {
    emotes = new Map(list.map((e) => [e.name, e]));
    scan(document);
    if (!panel.hidden) renderPanel();
  }

  async function loadEmotes() {
    try {
      const res = await fetch('https://7tv.io/v3/users/twitch/' + TWITCH_ID, { credentials: 'omit' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const raw = (await res.json()).emote_set?.emotes || [];
      const list = raw.map((e) => {
        const f = e.data.host.files[0];
        return {
          name: e.name,
          id: e.id,
          ratio: f && f.height ? f.width / f.height : 1,
          zeroWidth: !!(e.flags & 1 || e.data.flags & 256),
        };
      });
      if (!list.length) throw new Error('emoji seti boş');
      setEmotes(list);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)); } catch { /* depolama kapalı */ }
    } catch (err) {
      console.warn('[Rumble 7TV] Emojiler yüklenemedi:', err);
    }
  }

  const emoteUrl = (e, size) => `https://cdn.7tv.app/emote/${e.id}/${size}.webp`;

  function emoteImg(e, height, lazy) {
    const img = document.createElement('img');
    if (lazy) img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = e.name;
    img.title = e.name + ' (7TV)';
    // Boyut baştan verilir ki resim yüklenince sohbet kaymasın.
    img.style.height = height + 'px';
    img.style.width = Math.round(height * e.ratio) + 'px';
    img.src = emoteUrl(e, '2x');
    return img;
  }

  // ---- Mesajlardaki emojiler ----
  function processMessage(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    for (const node of nodes) {
      if (node.parentElement.closest('a')) continue;
      const parts = node.data.split(/(\s+)/);
      if (!parts.some((p) => emotes.has(p))) continue;

      const out = document.createDocumentFragment();
      let lastEmote = null; // zero-width emojiler bunun üstüne biner
      for (const part of parts) {
        const e = emotes.get(part);
        if (!e) {
          if (part.trim()) lastEmote = null;
          if (part) out.append(part);
          continue;
        }
        const img = emoteImg(e, EMOTE_HEIGHT);
        if (e.zeroWidth && lastEmote) {
          img.className = 'r7tv-zw';
          lastEmote.append(img);
        } else {
          lastEmote = document.createElement('span');
          lastEmote.className = 'r7tv-emote';
          lastEmote.append(img);
          out.append(lastEmote);
        }
      }
      node.replaceWith(out);
    }
  }

  // Kayan öğe sayfa düzenine göre değişebiliyor; listeden yukarı doğru aranır.
  function getScroller() {
    let el = document.querySelector('#chat-history-list');
    for (; el && el !== document.body; el = el.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return null;
  }

  function scan(root) {
    const messages = new Set(root.querySelectorAll(MESSAGE));
    const own = root.nodeType === Node.ELEMENT_NODE && root.closest(MESSAGE);
    if (own) messages.add(own);
    if (!messages.size) return;
    messages.forEach(remember);
    if (!emotes.size) return;

    const box = getScroller();
    const atBottom = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    messages.forEach(processMessage);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  // ---- Silinen mesajlar ----
  // Rumble silinen mesajın metnini uyarı yazısıyla değiştirir. İlk hali saklanıp üstü çizili gösterilir.
  const DELETED = 'chat-history--row--deleted';
  const originals = new WeakMap();

  function remember(message) {
    const row = message.closest('.js-chat-history-item');
    if (!row || row.classList.contains(DELETED) || originals.has(message)) return;
    originals.set(message, [...message.childNodes].map((n) => n.cloneNode(true)));
  }

  function restoreDeleted(row) {
    const message = row.querySelector('.js-chat-message');
    const nodes = originals.get(message);
    if (!nodes) return;
    message.classList.add('r7tv-deleted');
    message.title = 'Bu mesaj silindi';
    message.replaceChildren(...nodes.map((n) => {
      const copy = n.cloneNode(true);
      if (copy.nodeName !== 'IMG') return copy;
      // Resimlerin üstünü çizmek için sarmalayıcı gerekir.
      const wrap = document.createElement('span');
      wrap.className = 'r7tv-emote';
      wrap.append(copy);
      return wrap;
    }));
  }

  let watchedList = null;
  const deleteObserver = new MutationObserver((records) => {
    for (const rec of records) {
      if (rec.target.classList.contains(DELETED)) restoreDeleted(rec.target);
    }
  });

  function watchDeletions() {
    const list = document.querySelector('#chat-history-list');
    if (!list || list === watchedList) return;
    watchedList = list;
    deleteObserver.disconnect();
    deleteObserver.observe(list, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  // ---- Mesaj kutusu ----
  const getInput = () => document.querySelector(INPUT);

  function replaceRange(input, start, end, text) {
    const value = input.value.slice(0, start) + text + input.value.slice(end);
    const max = input.maxLength > 0 ? input.maxLength : 200;
    if (value.length > max) return false;
    input.value = value;
    input.focus();
    input.setSelectionRange(start + text.length, start + text.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function insertEmote(name) {
    const input = getInput();
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const space = start > 0 && !/\s/.test(input.value[start - 1]) ? ' ' : '';
    replaceRange(input, start, end, space + name + ' ');
  }

  function search(query) {
    const q = query.toLowerCase();
    const starts = [];
    const contains = [];
    for (const e of emotes.values()) {
      const i = e.name.toLowerCase().indexOf(q);
      if (i === 0) starts.push(e);
      else if (i > 0) contains.push(e);
    }
    return starts.concat(contains);
  }

  // ---- Arayüz ----
  const style = document.createElement('style');
  style.textContent = `
    .r7tv-emote { display: inline-block; position: relative; vertical-align: middle; margin: 1px; }
    .r7tv-emote img { display: block; max-width: none; object-fit: contain; }
    .r7tv-emote img.r7tv-zw { position: absolute; top: 0; left: 50%; transform: translateX(-50%); pointer-events: none; }
    .r7tv-pop { position: fixed; z-index: 2147483000; background: #14181d; color: #fff; border: 1px solid #38444f;
      border-radius: 8px; box-shadow: 0 6px 24px #000a; font: 14px/1.3 system-ui, sans-serif; overflow: hidden; }
    .r7tv-pop[hidden] { display: none !important; }
    .r7tv-row { display: flex; align-items: center; gap: 8px; padding: 4px 10px; cursor: pointer; }
    .r7tv-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .r7tv-row img { max-width: 80px; object-fit: contain; }
    .r7tv-row.r7tv-active { background: #85c742; color: #000; }
    .r7tv-panel { display: flex; flex-direction: column; }
    .r7tv-panel input { margin: 8px; padding: 6px 10px; background: #000; color: #fff; border: 1px solid #38444f; border-radius: 6px; font-size: 14px; }
    .r7tv-grid { flex: 1; overflow-y: auto; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 4px; padding: 0 8px 8px; }
    .r7tv-grid button { padding: 4px; background: none; border: 0; border-radius: 6px; cursor: pointer; }
    .r7tv-grid button:hover, .r7tv-grid button:focus-visible { background: #38444f; }
    .r7tv-grid img { display: block; max-width: 120px; object-fit: contain; }
    .r7tv-note { padding: 8px 10px; border-top: 1px solid #38444f; font-size: 12px; color: #b9c4cf; }
    .r7tv-note[hidden] { display: none; }
    .r7tv-open { font: 700 11px system-ui, sans-serif !important; }
    .r7tv-composer { position: relative; }
    .r7tv-composer textarea { padding-right: 76px !important; }
    .r7tv-inline { position: absolute; right: 44px; top: 15px; height: 20px; padding: 0 2px; background: none; border: 0; color: #d6e0ea; cursor: pointer; }
    .r7tv-inline:hover { color: #85c742; }

    .r7tv-ll { font: 700 11px system-ui, sans-serif !important; }
    .r7tv-ll.r7tv-on { color: #85c742 !important; }

    .chat-history--row:has(> .r7tv-reply) { position: relative; background: #ffffff14; }
    .r7tv-reply { position: absolute; top: 0; right: 4px; width: 26px; height: 24px; padding: 4px; display: flex; align-items: center;
      justify-content: center; background: #14181d; color: #fff; border: 1px solid #38444f; border-radius: 6px; cursor: pointer; }
    .r7tv-reply:hover { background: #85c742; color: #000; }
    .js-moderate-btn ~ .r7tv-reply { right: 36px; } /* moderatör menüsünün üstüne binmesin */

    .r7tv-deleted { text-decoration: line-through; }
    .r7tv-deleted .r7tv-emote::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; border-top: 2px solid currentColor; }

    /* Tiyatro modu: ekranda yalnızca player ve sohbet kalır */
    html:has(body.theater-mode) { overflow: hidden !important; }
    body.theater-mode header.header, body.theater-mode nav { visibility: hidden !important; }
    body.theater-mode .media-theater-container { position: fixed !important; inset: 0 !important; z-index: 2000 !important;
      width: 100vw !important; height: 100vh !important; max-height: none !important; aspect-ratio: auto !important; margin: 0 !important; }
  `;
  document.head.append(style);

  // Emoji paneli
  const panel = document.createElement('div');
  panel.className = 'r7tv-pop r7tv-panel';
  panel.hidden = true;
  const searchBox = document.createElement('input');
  searchBox.type = 'text';
  searchBox.placeholder = 'Emoji ara...';
  const grid = document.createElement('div');
  grid.className = 'r7tv-grid';
  const note = document.createElement('div');
  note.className = 'r7tv-note';
  note.textContent = 'Emoji göndermek için Rumble hesabına giriş yap.';
  panel.append(searchBox, grid, note);

  function renderPanel() {
    note.hidden = !!getInput();
    grid.replaceChildren(...search(searchBox.value.trim()).map((e) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.name = e.name;
      b.append(emoteImg(e, 32, true));
      return b;
    }));
  }

  function togglePanel(button) {
    panel.hidden = !panel.hidden;
    if (panel.hidden) return;
    const r = button.getBoundingClientRect();
    const width = Math.min(340, innerWidth - 16);
    // Düğme ekranın altındaysa panel yukarı doğru açılır.
    const up = r.top > innerHeight / 2;
    const space = up ? r.top - 16 : innerHeight - r.bottom - 16;
    panel.style.width = width + 'px';
    panel.style.height = Math.min(420, space) + 'px';
    panel.style.top = up ? 'auto' : r.bottom + 8 + 'px';
    panel.style.bottom = up ? innerHeight - r.top + 8 + 'px' : 'auto';
    panel.style.left = Math.max(8, Math.min(r.right - width, innerWidth - width - 8)) + 'px';
    searchBox.value = '';
    renderPanel();
    searchBox.focus();
  }

  searchBox.addEventListener('input', renderPanel);
  grid.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b) insertEmote(b.dataset.name);
  });

  function createButton(className) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className + ' r7tv-open';
    b.title = '7TV emojileri';
    b.textContent = '7TV';
    b.addEventListener('click', () => togglePanel(b));
    return b;
  }

  function addButtons() {
    const header = document.querySelector('.chat--header-buttons-wrapper');
    const headerButton = header?.querySelector('.r7tv-open');
    const smiley = document.querySelector('#chat--emoji-toggle-button');

    if (smiley) {
      // Mesaj kutusunda, Rumble'ın gülen yüz düğmesinin solunda
      headerButton?.remove();
      const wrapper = smiley.parentElement;
      if (!wrapper.querySelector('.r7tv-open')) {
        wrapper.classList.add('r7tv-composer');
        smiley.before(createButton('r7tv-inline'));
      }
    } else if (header && !headerButton) {
      // Mesaj kutusu yoksa (giriş yapılmamışsa) sohbet başlığında
      header.prepend(createButton('chat--header-button'));
    }
  }

  // Otomatik tamamlama
  const menu = document.createElement('div');
  menu.className = 'r7tv-pop';
  menu.hidden = true;
  let matches = [];
  let active = 0;
  let navigated = false; // ok tuşları kullanılmadıysa Enter mesajı normal gönderir

  function currentWord(input) {
    const end = input.selectionStart ?? 0;
    const start = end - input.value.slice(0, end).match(/\S*$/)[0].length;
    return { start, end, word: input.value.slice(start, end) };
  }

  function closeMenu() {
    menu.hidden = true;
    matches = [];
  }

  function openMenu(input, query) {
    matches = search(query).slice(0, MAX_SUGGESTIONS);
    if (!matches.length) return closeMenu();
    active = 0;
    navigated = false;
    menu.replaceChildren(...matches.map((e, i) => {
      const row = document.createElement('div');
      row.className = 'r7tv-row';
      row.dataset.index = i;
      const label = document.createElement('span');
      label.textContent = e.name;
      row.append(emoteImg(e, 26), label);
      return row;
    }));
    highlight();
    const r = input.getBoundingClientRect();
    menu.style.left = Math.max(8, r.left) + 'px';
    menu.style.width = Math.max(200, Math.min(r.width, 340)) + 'px';
    menu.style.bottom = innerHeight - r.top + 6 + 'px';
    menu.hidden = false;
  }

  function highlight() {
    [...menu.children].forEach((row, i) => row.classList.toggle('r7tv-active', i === active));
  }

  function accept(input, index) {
    const e = matches[index];
    const { start, end } = currentWord(input);
    closeMenu();
    if (e) replaceRange(input, start, end, e.name + ' ');
    closeMenu();
  }

  document.addEventListener('input', (ev) => {
    if (!ev.target.matches?.(INPUT)) return;
    const { word } = currentWord(ev.target);
    // ":pog" yazınca liste kendiliğinden açılır
    if (/^:[^\s:]{2,}$/.test(word)) openMenu(ev.target, word.slice(1));
    else closeMenu();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !panel.hidden) panel.hidden = true;
    const input = ev.target;
    if (!input.matches?.(INPUT) || ev.isComposing) return;

    if (menu.hidden) {
      // Tab: yazılan kelimeyi tamamla
      if (ev.key !== 'Tab' || ev.shiftKey) return;
      const query = currentWord(input).word.replace(/^:/, '');
      if (!query) return;
      openMenu(input, query);
      if (!matches.length) return;
      if (matches.length === 1) accept(input, 0);
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      active = (active + (ev.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      navigated = true;
      highlight();
    } else if (ev.key === 'Tab' || (ev.key === 'Enter' && navigated)) {
      accept(input, active);
    } else {
      if (ev.key === 'Enter' || ev.key === 'Escape') closeMenu();
      return;
    }
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, true);

  menu.addEventListener('mousedown', (ev) => {
    ev.preventDefault(); // odak mesaj kutusunda kalsın
    const row = ev.target.closest('.r7tv-row');
    const input = getInput();
    if (row && input) accept(input, Number(row.dataset.index));
  });

  document.addEventListener('mousedown', (ev) => {
    if (!menu.contains(ev.target)) closeMenu();
    if (!panel.contains(ev.target) && !ev.target.closest?.('.r7tv-open, ' + INPUT)) panel.hidden = true;
  });

  document.body.append(panel, menu);

  // ---- Yanıtla ----
  // Tek düğme vardır; fare hangi mesajın üstündeyse oraya taşınır.
  const replyButton = document.createElement('button');
  replyButton.type = 'button';
  replyButton.className = 'r7tv-reply';
  replyButton.title = 'Yanıtla';
  replyButton.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
    'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 6 6v3"/></svg>';
  let replyTag = ''; // kutunun başına en son eklenen etiket

  document.addEventListener('mouseover', (ev) => {
    const row = ev.target.closest?.('#chat-history-list > .js-chat-history-item[data-username]');
    if (!row || !getInput()) replyButton.remove();
    else if (replyButton.parentElement !== row) row.append(replyButton);
  });

  replyButton.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const input = getInput();
    const name = replyButton.parentElement?.dataset.username;
    if (!input || !name) return;
    const tag = `@${name} `;
    // Başka birine yanıt seçildiyse önceki etiketin yerine geçer.
    const old = [tag, replyTag].find((t) => t && input.value.startsWith(t)) || '';
    if (!replaceRange(input, 0, old.length, tag)) return;
    replyTag = tag;
    input.setSelectionRange(input.value.length, input.value.length);
  });

  // Tiyatro modu açılıp kapanınca player yeni boyuta göre kendini ayarlasın.
  let theater = document.body.classList.contains('theater-mode');
  new MutationObserver(() => {
    const now = document.body.classList.contains('theater-mode');
    if (now === theater) return;
    theater = now;
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---- Düşük gecikme ----
  // Rumble canlı yayını hls.js ile oynatır. Bu mod yeni parçaları daha sık sorar ve biriken
  // tamponu yayını hafif hızlandırarak eritir. Takılma olursa payı artırır.
  const LL_KEY = 'rumble7tv:lowLatency';
  const LL_RELOAD = 1000;     // yeni parça sorma aralığı (ms)
  const LL_MIN_BUFFER = 1.5;  // hedeflenen en düşük tampon (sn)
  const LL_MAX_BUFFER = 4;    // takılmalardan sonra çıkabileceği en yüksek pay
  const LL_MAX_BEHIND = 25;   // bundan gerideysen yayını bilerek geri sarmışsındır, karışılmaz

  let llOn = true;
  try { llOn = localStorage.getItem(LL_KEY) !== 'off'; } catch { /* depolama kapalı */ }
  let llVideo = null;
  let llHls = null;
  let llHooked = null;
  let llBuffer = LL_MIN_BUFFER;
  let llLastStall = 0;
  let llSamples = [];
  let llRate = 1;             // bizim verdiğimiz hız

  const llButton = document.createElement('button');
  llButton.type = 'button';
  llButton.className = 'chat--header-button r7tv-ll';

  // Player'ın hls.js nesnesi dışarı açık değil; olay gönderirken yakalanır.
  function llHook() {
    const proto = window.Hls?.prototype;
    if (!proto?.trigger || proto === llHooked) return;
    llHooked = proto;
    const original = proto.trigger;
    proto.trigger = function (...args) {
      if (this !== llHls && llVideo && this.media === llVideo) llHls = this;
      return original.apply(this, args);
    };
  }

  // hls.js parça listesini uzun aralıklarla yeniler; canlı yayında bekleme kısaltılır.
  function llFastReload(hls) {
    const controller = hls.levelController;
    if (!controller?.scheduleLoading || controller.r7tv) return;
    controller.r7tv = true;
    const original = controller.scheduleLoading;
    controller.scheduleLoading = function (level, directives, loaded) {
      const details = loaded || level?.details;
      if (llOn && details?.live) {
        // Saatler süren yayında liste büyür, daha seyrek istenir.
        const wait = details.fragments.length > 4000 ? LL_RELOAD * 3 : LL_RELOAD;
        details.requestScheduled = Math.min(details.requestScheduled, performance.now() + wait);
      }
      return original.call(this, level, directives, loaded);
    };
  }

  function llSetRate(rate) {
    if (!llVideo || llRate === rate) return;
    // Hızı kullanıcı değiştirdiyse dokunma.
    if (Math.abs(llVideo.playbackRate - llRate) < 0.001) llVideo.playbackRate = rate;
    llRate = rate;
  }

  function llStalled() {
    if (!llOn || llVideo.seeking || llSamples.length < 8) return;
    llBuffer = Math.min(LL_MAX_BUFFER, llBuffer + 0.5);
    llLastStall = Date.now();
    llSamples = [];
    llSetRate(1);
  }

  function llTick() {
    llHook();
    const video = [...document.querySelectorAll('.videoPlayer-Rumble-cls video')]
      .find((v) => v.currentSrc.startsWith('blob:')) || null;
    if (video !== llVideo) {
      llSetRate(1);
      llVideo?.removeEventListener('waiting', llStalled);
      llVideo = video;
      llHls = null;
      llRate = 1;
      llSamples = [];
      llBuffer = LL_MIN_BUFFER;
      video?.addEventListener('waiting', llStalled);
    }

    let behind = null; // canlı değilse null
    const details = llHls?.levels?.[llHls.currentLevel]?.details;
    if (details?.live && video.buffered.length) {
      llFastReload(llHls);
      behind = llHls.latency;
    }

    llButton.classList.toggle('r7tv-on', llOn);
    llButton.textContent = llOn && behind > 0 && behind < 100 ? behind.toFixed(1) : '⚡';
    llButton.title = `Düşük gecikme: ${llOn ? 'açık' : 'kapalı'}` +
      (behind > 0 ? ` (canlının ${behind.toFixed(1)} sn gerisinde)` : '');

    if (!llOn || behind === null || behind > LL_MAX_BEHIND || video.paused || video.seeking || video.readyState < 3) {
      llSamples = [];
      llSetRate(1);
      return;
    }

    const now = Date.now();
    llSamples.push({ t: now, ahead: video.buffered.end(video.buffered.length - 1) - video.currentTime });
    // Bir parça bitmeden yayımlanmaz; gecikme son dakikaların en uzun parçasının altına inerse yayın takılır.
    const longest = Math.max(...details.fragments.slice(-40).map((f) => f.duration));
    const watch = Math.min(20000, Math.max(6000, longest * 2000));
    llSamples = llSamples.filter((s) => now - s.t < watch);
    if (now - llSamples[0].t < watch / 2) return;

    // Uzun süre takılma yoksa payı yavaşça geri azalt.
    if (llBuffer > LL_MIN_BUFFER && now - llLastStall > 120000) {
      llBuffer = Math.max(LL_MIN_BUFFER, llBuffer - 0.25);
      llLastStall = now;
    }

    // Parçalar düzensiz geldiği için anlık değere değil, son saniyelerin en düşüğüne bakılır.
    const lowest = Math.min(...llSamples.map((s) => s.ahead));
    const extra = Math.min(lowest, behind - longest) - llBuffer;
    if (extra > 1) llSetRate(1.1);
    else if (extra > 0.3) llSetRate(1.05);
    else if (extra <= 0) llSetRate(1);
  }

  llButton.addEventListener('click', () => {
    llOn = !llOn;
    try { localStorage.setItem(LL_KEY, llOn ? 'on' : 'off'); } catch { /* depolama kapalı */ }
    if (!llOn) llSetRate(1);
    llTick();
  });

  setInterval(() => {
    const header = document.querySelector('.chat--header-buttons-wrapper');
    if (header && llButton.parentElement !== header) header.prepend(llButton);
    llTick();
  }, 250);

  // ---- Başlat ----
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (Array.isArray(cached)) setEmotes(cached);
  } catch { /* bozuk önbellek: ağdan yüklenecek */ }

  new MutationObserver((records) => {
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) scan(node);
        else if (node.nodeType === Node.TEXT_NODE && node.parentElement?.closest(MESSAGE)) scan(node.parentElement);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  scan(document);
  watchDeletions();
  setInterval(watchDeletions, 2000);

  addButtons();
  setInterval(addButtons, 2000);
  loadEmotes();
  setInterval(loadEmotes, REFRESH_MINUTES * 60 * 1000);
})();
