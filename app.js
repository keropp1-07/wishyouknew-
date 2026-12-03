(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  var H = 3600000;
  var PALETTE = ["#d95c52", "#e8863a", "#f0b84a", "#a9b54b", "#5d9a6a", "#3f9c92", "#5b8fb0", "#8a74c4", "#b0629f", "#d9667f", "#a67c5b", "#8f8478"];

  // ---- setup -------------------------------------------------------------
  var cfg = window.NEVER_SENT || {};
  var live = !!(window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    cfg.SUPABASE_URL.indexOf("YOUR-") === -1 && cfg.SUPABASE_ANON_KEY.indexOf("YOUR-") === -1);
  var sb = live ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  var DEMO = [
    { id: "d1", to_name: "Maya", color: "#5b8fb0", hrs: 5, body: "You taught me to drive in that awful green car and I never said thank you. I still check the mirrors twice because of you." },
    { id: "d2", to_name: "Dad", color: "#5d9a6a", hrs: 9, body: "I'm sorry I got angry that you missed the game. I always knew you were standing at the back.", dev_reply: "This one got me. I hope he reads it.", song_title: "Cats in the Cradle", song_artist: "Harry Chapin" },
    { id: "d3", to_name: "Leo", color: "#e8863a", hrs: 52, body: "I'm glad you moved to Wellington. I'm still annoyed you didn't say goodbye." }
  ];

  var wall = $("wall"), hist = $("history"), countEl = $("count"), search = $("search"), form = $("form");
  var toEl = $("to"), textEl = $("text"), counter = $("counter"), sendBtn = $("send"), statusEl = $("status"), modeNote = $("modenote");
  var customEl = $("custom"), swatchBox = $("swatches"), sheet = $("sheet"), openBtn = $("open");
  var songFind = $("songfind"), songRes = $("songres"), songChosen = $("songchosen"), songLink = $("songlink"), songTime = $("songtime");

  var messages = [];
  var lastSig = "";
  var loaded = false;
  var view = "wall", mineOnly = false, query = "";
  var mineIds = [];
  var selected = PALETTE[1];
  var song = null;

  try { var mi = JSON.parse(localStorage.getItem("never-sent-mine-ids") || "[]"); if (Array.isArray(mi)) mineIds = mi; } catch (e) {}

  // ---- small helpers -----------------------------------------------------
  function safeColor(c) { return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#8b8d98"; }
  function lum(hex) {
    var n = parseInt(hex.slice(1), 16);
    var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255);
  }
  function ink(hex) {
    var L = lum(hex);
    return (L + 0.05) / 0.0587 >= 1.05 / (L + 0.05) ? "#2b1c14" : "#fff8f0";
  }
  function tsOf(m) { return m.created_at ? new Date(m.created_at).getTime() : 0; }
  function ago(ts) {
    var d = Date.now() - ts;
    if (d < 60000) return "just now";
    if (d < H) return Math.floor(d / 60000) + " min ago";
    if (d < 24 * H) return Math.floor(d / H) + " h ago";
    var days = Math.floor(d / (24 * H));
    return days === 1 ? "1 day ago" : days + " days ago";
  }
  function isHttps(u) { return typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u); }
  function isArt(u) { return typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i.test(u); }
  function isPreview(u) { return typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(mzstatic|apple)\.com\//i.test(u); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function parseTime(s) {
    var m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(s);
    var secs;
    if (m) {
      if (+m[3] > 59) return null;
      secs = (m[1] ? +m[1] * 3600 : 0) + (+m[2]) * 60 + (+m[3]);
    } else if (/^\d{1,5}$/.test(s)) {
      secs = +s;
    } else {
      return null;
    }
    return secs <= 21600 ? secs : null;
  }
  function fmtTime(secs) {
    var h = Math.floor(secs / 3600), mm = Math.floor((secs % 3600) / 60), ss = Math.floor(secs % 60);
    return h ? h + ":" + pad(mm) + ":" + pad(ss) : mm + ":" + pad(ss);
  }
  function uuid() {
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  function kindOf(href) {
    var u; try { u = new URL(href); } catch (e) { return null; }
    var h = u.hostname.toLowerCase().replace(/^www\./, "");
    var kind = "";
    if (h === "music.youtube.com") kind = "YouTube Music";
    else if (h === "youtu.be" || /(^|\.)youtube\.com$/.test(h)) kind = "YouTube";
    else if (h === "open.spotify.com") kind = "Spotify";
    else if (h === "music.apple.com" || h === "itunes.apple.com") kind = "Apple Music";
    else if (/(^|\.)soundcloud\.com$/.test(h)) kind = "SoundCloud";
    else if (/(^|\.)bandcamp\.com$/.test(h)) kind = "Bandcamp";
    else if (/(^|\.)deezer\.com$/.test(h)) kind = "Deezer";
    return { kind: kind, url: u };
  }
  function isYouTube(kind) { return kind === "YouTube" || kind === "YouTube Music"; }
  function startSeconds(u) {
    var raw = u.searchParams.get("t") || u.searchParams.get("start");
    if (!raw && u.hash) { var hm = /[#&]t=([\d:]+)/.exec(u.hash); if (hm) raw = hm[1]; }
    if (!raw) return null;
    if (/^\d+s?$/.test(raw)) return Math.min(+raw.replace("s", ""), 21600);
    var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
    if (m && (m[1] || m[2] || m[3])) return Math.min((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0), 21600);
    return parseTime(raw);
  }
  function playUrl(link, secs) {
    try {
      var u = new URL(link);
      var k = kindOf(link);
      if (secs !== null && k && isYouTube(k.kind)) u.searchParams.set("t", String(secs));
      return u.href;
    } catch (e) { return link; }
  }
  function bigArt(u) { return u.replace("100x100bb", "300x300bb"); }

  // ---- 30 second previews ---------------------------------------------------
  var audio = new Audio();
  var playing = null;
  function resetBtn(b) { b.textContent = "Play 30s preview"; }
  audio.addEventListener("ended", function () { if (playing) { resetBtn(playing); playing = null; } });
  function togglePreview(btn, url) {
    if (playing === btn) { audio.pause(); resetBtn(btn); playing = null; return; }
    if (playing) resetBtn(playing);
    audio.src = url;
    playing = btn;
    btn.textContent = "Pause";
    var p = audio.play();
    if (p && p.catch) p.catch(function () { btn.textContent = "Can't play"; playing = null; });
  }

  // ---- song block on a message ----------------------------------------------
  function songBlock(m) {
    var sg = el("div", "song");
    if (isArt(m.song_art)) {
      var img = el("img", "cover");
      img.src = bigArt(m.song_art); img.alt = ""; img.loading = "lazy";
      sg.appendChild(img);
    } else {
      sg.appendChild(el("div", "nocover"));
    }
    var d = isHttps(m.song_link) ? kindOf(m.song_link) : null;
    var info = el("div", "info");
    var title = m.song_title ? String(m.song_title).slice(0, 80) : ((d && d.kind ? d.kind : "Song") + " link");
    info.appendChild(el("span", "name", title));
    if (m.song_artist) info.appendChild(el("span", "sub", String(m.song_artist).slice(0, 60)));
    var hasSec = typeof m.song_start === "number" && m.song_start >= 0 && m.song_start <= 21600;
    if (hasSec) info.appendChild(el("span", "sub", "Play from " + fmtTime(m.song_start)));
    var acts = el("div", "acts");
    if (isPreview(m.song_preview)) {
      var pb = el("button", "pbtn", "Play 30s preview");
      pb.type = "button";
      pb.addEventListener("click", function () { togglePreview(pb, m.song_preview); });
      acts.appendChild(pb);
    }
    var a = el("a");
    a.target = "_blank"; a.rel = "noopener noreferrer";
    if (isHttps(m.song_link)) {
      a.href = playUrl(m.song_link, hasSec ? m.song_start : null);
      a.textContent = hasSec && d && isYouTube(d.kind) ? "Listen from " + fmtTime(m.song_start) : "Listen";
    } else {
      a.href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(String(m.song_title || "").slice(0, 80) + " " + String(m.song_artist || "").slice(0, 60));
      a.textContent = "Search to listen";
    }
    acts.appendChild(a);
    info.appendChild(acts);
    sg.appendChild(info);
    return sg;
  }
  function replyBlock(m) {
    var r = el("div", "reply");
    r.appendChild(el("span", "rwho", "Reply from the dev"));
    r.appendChild(el("p", "rbody", String(m.dev_reply).slice(0, 300)));
    return r;
  }
  function hasSong(m) { return !!(m.song_title || isHttps(m.song_link)); }

  // ---- rendering --------------------------------------------------------------
  function visible() {
    var list = messages.filter(function (m) {
      if (mineOnly && mineIds.indexOf(m.id) === -1) return false;
      if (!query) return true;
      var hay = [m.to_name, m.body, m.song_title, m.song_artist, m.dev_reply].map(function (x) { return String(x || ""); }).join(" ").toLowerCase();
      return hay.indexOf(query) !== -1;
    });
    list.sort(function (a, b) { return tsOf(b) - tsOf(a); });
    return list;
  }
  function emptyText() {
    return query ? "Nothing matches that search." : mineOnly ? "You haven't added anything from this browser yet." : "The wall is empty. Write the first message and it shows up here.";
  }
  function whenText(m) {
    return (m.example ? "Example, " : "") + (m.created_at ? ago(tsOf(m)) : "");
  }
  function render() {
    var list = visible();
    wall.hidden = view === "history";
    hist.hidden = view !== "history";
    wall.replaceChildren();
    hist.replaceChildren();
    countEl.textContent = !loaded ? "Loading" : list.length + (list.length === 1 ? " message" : " messages") + (query ? " found" : "");
    playing = null;

    if (view === "history") { renderHistory(list); return; }

    if (loaded && list.length === 0) {
      wall.style.columnWidth = "auto";
      wall.appendChild(el("div", "empty", emptyText()));
      return;
    }
    wall.style.columnWidth = "";
    list.forEach(function (m) {
      var c = safeColor(m.color);
      var text = String(m.body || "").slice(0, 500);
      var card = el("article", "card" + (text.length <= 90 ? " big" : ""));
      card.style.background = c;
      card.style.color = ink(c);
      card.appendChild(el("div", "to", "To " + (m.to_name ? String(m.to_name).slice(0, 40) : "someone")));
      card.appendChild(el("p", "msg", text));
      if (hasSong(m)) card.appendChild(songBlock(m));
      if (m.dev_reply) card.appendChild(replyBlock(m));
      var foot = el("div", "foot");
      foot.appendChild(el("span", null, whenText(m)));
      card.appendChild(foot);
      wall.appendChild(card);
    });
  }
  function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); }
  function dayLabel(ts) {
    var k = dayKey(ts), t = Date.now();
    if (k === dayKey(t)) return "Today";
    if (k === dayKey(t - 24 * H)) return "Yesterday";
    return new Date(ts).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function renderHistory(list) {
    if (loaded && list.length === 0) { hist.appendChild(el("div", "empty", emptyText())); return; }
    var curKey = null, rows = null;
    list.forEach(function (m) {
      var ts = tsOf(m);
      var k = ts ? dayKey(ts) : "none";
      if (k !== curKey) {
        curKey = k;
        var day = el("section", "day");
        day.appendChild(el("h3", null, ts ? dayLabel(ts) : "Earlier"));
        rows = el("div", "rows");
        day.appendChild(rows);
        hist.appendChild(day);
      }
      var row = el("article", "row");
      var chip = el("div", "chip");
      chip.style.background = safeColor(m.color);
      var body = el("div", "body");
      var head = el("div", "rhead");
      head.appendChild(el("span", null, "To " + (m.to_name ? String(m.to_name).slice(0, 40) : "someone")));
      head.appendChild(el("span", null, (m.example ? "Example, " : "") + (ts ? new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "")));
      body.appendChild(head);
      body.appendChild(el("p", "rtext", String(m.body || "").slice(0, 500)));
      if (hasSong(m)) body.appendChild(songBlock(m));
      if (m.dev_reply) body.appendChild(replyBlock(m));
      row.appendChild(chip); row.appendChild(body);
      rows.appendChild(row);
    });
  }

  // ---- loading messages ---------------------------------------------------------
  function loadMessages() {
    return sb.from("messages").select("*").eq("status", "approved").order("created_at", { ascending: false }).limit(300)
      .then(function (r) {
        if (r.error) throw r.error;
        var rows = r.data || [];
        var sig = rows.map(function (x) { return x.id + ":" + (x.replied_at || ""); }).join(",");
        var first = !loaded;
        messages = rows;
        loaded = true;
        modeNote.textContent = "";
        if (first || sig !== lastSig) { lastSig = sig; render(); }
      })
      .catch(function () {
        loaded = true;
        modeNote.textContent = "Can't reach the wall right now. What you see may be out of date.";
        render();
      });
  }
  function loadDemo() {
    var now = Date.now();
    var mine = [];
    try { mine = JSON.parse(localStorage.getItem("never-sent-demo") || "[]"); } catch (e) {}
    if (!Array.isArray(mine)) mine = [];
    messages = DEMO.map(function (s) {
      var o = {}; for (var k in s) o[k] = s[k];
      o.created_at = new Date(now - s.hrs * H).toISOString(); o.example = true;
      return o;
    }).concat(mine);
    loaded = true;
    modeNote.textContent = "Demo mode. Add your Supabase details to config.js to turn on the shared wall. Anything you add here stays in this browser.";
    render();
  }

  // ---- panel, tabs, colors ----------------------------------------------------------
  PALETTE.slice(0, 6).forEach(function (c) { var i = el("i"); i.style.background = c; $("strip").appendChild(i); });
  PALETTE.forEach(function (c, idx) {
    var lab = el("label", "sw");
    var inp = el("input");
    inp.type = "radio"; inp.name = "color"; inp.value = c; inp.setAttribute("aria-label", "Color " + (idx + 1));
    if (c === selected) inp.checked = true;
    var sp = el("span"); sp.style.background = c;
    inp.addEventListener("change", function () { selected = c; customEl.value = c; });
    lab.appendChild(inp); lab.appendChild(sp);
    swatchBox.appendChild(lab);
  });
  customEl.addEventListener("input", function () {
    selected = customEl.value;
    var radios = swatchBox.querySelectorAll("input");
    for (var i = 0; i < radios.length; i++) radios[i].checked = false;
  });

  function setStatus(t) { statusEl.textContent = t; }
  function openSheet() { sheet.hidden = false; setStatus(""); setTimeout(function () { textEl.focus(); }, 30); }
  function closeSheet() { sheet.hidden = true; openBtn.focus(); }
  openBtn.addEventListener("click", openSheet);
  $("close").addEventListener("click", closeSheet);
  sheet.addEventListener("click", function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });
  textEl.addEventListener("input", function () { counter.textContent = textEl.value.length + " / 500"; });
  search.addEventListener("input", function () { query = search.value.trim().toLowerCase(); render(); });
  function setView(v) {
    view = v;
    $("tabwall").setAttribute("aria-pressed", v === "wall" ? "true" : "false");
    $("tabhist").setAttribute("aria-pressed", v === "history" ? "true" : "false");
    render();
  }
  $("tabwall").addEventListener("click", function () { setView("wall"); });
  $("tabhist").addEventListener("click", function () { setView("history"); });
  $("mineonly").addEventListener("change", function (e) { mineOnly = e.target.checked; render(); });
  function rememberMine(id) {
    if (mineIds.indexOf(id) === -1) {
      mineIds.push(id);
      try { localStorage.setItem("never-sent-mine-ids", JSON.stringify(mineIds.slice(-200))); } catch (e) {}
    }
  }

  // ---- song search (Apple's free iTunes Search API) -----------------------------------
  var seq = 0, timer = null;

  function jsonp(url) {
    return new Promise(function (resolve, reject) {
      var cb = "ns_cb_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      var s = document.createElement("script");
      var t = setTimeout(function () { cleanup(); reject(new Error("timeout")); }, 8000);
      function cleanup() { clearTimeout(t); try { delete window[cb]; } catch (e) { window[cb] = undefined; } if (s.parentNode) s.parentNode.removeChild(s); }
      window[cb] = function (d) { cleanup(); resolve(d); };
      s.onerror = function () { cleanup(); reject(new Error("script")); };
      s.src = url + "&callback=" + cb;
      document.head.appendChild(s);
    });
  }
  function itunes(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); })
      .catch(function () { return jsonp(url); })
      .then(function (d) {
        return (d && d.results ? d.results : []).filter(function (r) { return r && typeof r.trackName === "string" && typeof r.artistName === "string"; });
      });
  }
  function itunesSearch(term) {
    return itunes("https://itunes.apple.com/search?media=music&entity=song&limit=8&term=" + encodeURIComponent(term));
  }
  function itunesLookup(id) {
    return itunes("https://itunes.apple.com/lookup?id=" + encodeURIComponent(id));
  }
  function fetchJson(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); });
  }
  function cleanTitle(t) {
    if (typeof t !== "string") return "";
    return t.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/official.*$/i, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  }

  function showResults(list) {
    list.forEach(function (r) {
      var b = el("button", "opt");
      b.type = "button";
      if (typeof r.artworkUrl100 === "string" && isArt(r.artworkUrl100)) {
        var img = el("img"); img.src = r.artworkUrl100; img.alt = ""; img.loading = "lazy";
        b.appendChild(img);
      } else {
        b.appendChild(el("div", "nocover"));
      }
      var t = el("div", "t");
      t.appendChild(el("span", null, r.trackName.slice(0, 80)));
      var sub = r.artistName.slice(0, 60) + (typeof r.collectionName === "string" && r.collectionName ? " , " + r.collectionName.slice(0, 50) : "");
      t.appendChild(el("small", null, sub.replace(" , ", " - ")));
      b.appendChild(t);
      b.addEventListener("click", function () { setSong(r); });
      songRes.appendChild(b);
    });
  }
  function setSong(r) {
    song = {
      title: String(r.trackName).trim().slice(0, 80),
      artist: String(r.artistName).trim().slice(0, 60),
      art: isArt(r.artworkUrl100) ? r.artworkUrl100 : null,
      preview: isPreview(r.previewUrl) ? r.previewUrl : null,
      url: isHttps(r.trackViewUrl) ? r.trackViewUrl : null
    };
    songFind.value = "";
    songRes.replaceChildren();
    updateChosen();
  }
  function updateChosen() {
    songChosen.replaceChildren();
    var l = songLink.value.trim();
    if (!song && !l) { songChosen.hidden = true; return; }
    songChosen.hidden = false;
    if (song && song.art) { var img = el("img"); img.src = bigArt(song.art); img.alt = ""; songChosen.appendChild(img); }
    else songChosen.appendChild(el("div", "nocover"));
    var info = el("div", "info");
    if (song) {
      info.appendChild(el("strong", null, song.title));
      info.appendChild(el("span", null, song.artist));
    } else {
      var d = kindOf(l);
      info.appendChild(el("strong", null, (d && d.kind ? d.kind : "Song") + " link"));
      info.appendChild(el("span", null, "Search by name to add the title and cover"));
    }
    songChosen.appendChild(info);
    var clr = el("button", "clear", "Clear");
    clr.type = "button";
    clr.addEventListener("click", clearSong);
    songChosen.appendChild(clr);
  }
  function clearSong() {
    song = null; songLink.value = ""; songTime.value = ""; songFind.value = "";
    songRes.replaceChildren();
    updateChosen();
  }

  function runSearch(term) {
    var my = ++seq;
    songRes.replaceChildren(el("p", "hint", "Searching..."));
    itunesSearch(term).then(function (list) {
      if (my !== seq) return;
      songRes.replaceChildren();
      if (!list.length) { songRes.appendChild(el("p", "hint", "No matches. Try adding the artist name.")); return; }
      showResults(list);
    }).catch(function () {
      if (my !== seq) return;
      songRes.replaceChildren(el("p", "hint", "Couldn't search right now. Try again in a moment."));
    });
  }

  function lookupFromLink(d) {
    if (d.kind === "Apple Music") {
      var id = d.url.searchParams.get("i");
      if (!id) { var m = /(\d{6,})\/?$/.exec(d.url.pathname); id = m ? m[1] : ""; }
      if (!id) return Promise.resolve(null);
      return itunesLookup(id).then(function (list) { return list.length ? { pick: list[0] } : null; });
    }
    var oe = null;
    if (d.kind === "Spotify") oe = "https://open.spotify.com/oembed?url=" + encodeURIComponent(d.url.href);
    else if (isYouTube(d.kind)) oe = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(d.url.href);
    if (!oe) return Promise.resolve(null);
    return fetchJson(oe).then(function (j) {
      var term = cleanTitle(j && j.title);
      if (!term) return null;
      return itunesSearch(term).then(function (list) { return list.length ? { list: list } : null; });
    });
  }
  function handleLink(v) {
    var d = kindOf(v);
    if (!d || d.url.protocol !== "https:") { songRes.replaceChildren(el("p", "hint", "Links need to start with https://")); return; }
    songLink.value = v.slice(0, 300);
    var secs = startSeconds(d.url);
    if (secs !== null && !songTime.value.trim()) songTime.value = fmtTime(secs);
    songFind.value = "";
    var my = ++seq;
    songRes.replaceChildren(el("p", "hint", "Looking up the song..."));
    function fallback() {
      if (my !== seq) return;
      songRes.replaceChildren(el("p", "hint", "Link added. Couldn't read the song from it, so search by name to add the title and cover."));
      updateChosen();
    }
    lookupFromLink(d).then(function (res) {
      if (my !== seq) return;
      if (res && res.pick) { setSong(res.pick); return; }
      if (res && res.list) {
        songRes.replaceChildren(el("p", "hint", "Found a few matches. Pick the right one."));
        showResults(res.list);
        updateChosen();
        return;
      }
      fallback();
    }).catch(fallback);
  }
  songFind.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });
  songFind.addEventListener("input", function () {
    var v = songFind.value.trim();
    clearTimeout(timer);
    if (/^https?:\/\//i.test(v)) { timer = setTimeout(function () { handleLink(v); }, 200); return; }
    if (v.length < 2) { ++seq; songRes.replaceChildren(); return; }
    timer = setTimeout(function () { runSearch(v); }, 350);
  });

  // ---- sending ------------------------------------------------------------------------------
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var text = textEl.value.trim();
    if (!text) { setStatus("Write something first."); return; }
    var link = songLink.value.trim();
    if (link && !isHttps(link)) { setStatus("The song link needs to start with https://"); return; }
    var tm = songTime.value.trim();
    var secs = null;
    if (tm) {
      secs = parseTime(tm);
      if (secs === null) { setStatus("The time looks like 1:42"); return; }
      if (!song && !link) { setStatus("Pick a song or paste a link first."); return; }
    }
    var last = 0;
    try { last = +localStorage.getItem("never-sent-last") || 0; } catch (e) {}
    if (Date.now() - last < 20000) { setStatus("Give it a few seconds before sending another."); return; }

    var row = {
      id: uuid(),
      to_name: toEl.value.trim().slice(0, 40) || "someone",
      body: text.slice(0, 500),
      color: safeColor(selected)
    };
    if (song) {
      row.song_title = song.title;
      row.song_artist = song.artist;
      if (song.art) row.song_art = song.art;
      if (song.preview) row.song_preview = song.preview;
    }
    var finalLink = link || (song && song.url) || "";
    if (finalLink) row.song_link = finalLink.slice(0, 300);
    if (secs !== null) row.song_start = secs;

    sendBtn.disabled = true;
    var p;
    if (live) {
      p = sb.from("messages").insert(row).then(function (r) { if (r.error) throw r.error; });
    } else {
      p = new Promise(function (resolve) {
        var mine = [];
        try { mine = JSON.parse(localStorage.getItem("never-sent-demo") || "[]"); } catch (e) {}
        if (!Array.isArray(mine)) mine = [];
        row.created_at = new Date().toISOString();
        mine.push(row);
        try { localStorage.setItem("never-sent-demo", JSON.stringify(mine.slice(-50))); } catch (e) {}
        messages.push(row);
        resolve();
      });
    }
    p.then(function () {
      rememberMine(row.id);
      try { localStorage.setItem("never-sent-last", String(Date.now())); } catch (e) {}
      textEl.value = ""; toEl.value = ""; counter.textContent = "0 / 500";
      clearSong();
      setStatus("");
      closeSheet();
      if (live) {
        modeNote.textContent = "Sent. If a message looks risky it is checked by a person first, so it can take a little while to show.";
        loadMessages();
      } else {
        render();
      }
    }).catch(function () {
      setStatus("Couldn't send it. Check your connection and try again.");
    }).then(function () { sendBtn.disabled = false; });
  });

  // ---- start --------------------------------------------------------------------------------------
  render();
  if (live) {
    loadMessages();
    setInterval(loadMessages, 30000);
  } else {
    loadDemo();
  }
})();

(function () {
  var u = (window.NEVER_SENT && window.NEVER_SENT.BUY_ME_A_COFFEE_URL) || "";
  var a = document.getElementById("coffee");
  if (a && /^https:\/\/(www\.)?(buymeacoffee\.com|ko-fi\.com)\/[^\s]+$/i.test(u) && u.indexOf("YOUR-NAME") < 0) {
    a.href = u;
    a.hidden = false;
  }
})();
