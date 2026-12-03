(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  var cfg = window.NEVER_SENT || {};
  var ready = !!(window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    cfg.SUPABASE_URL.indexOf("YOUR-") === -1 && cfg.SUPABASE_ANON_KEY.indexOf("YOUR-") === -1);

  if (!ready) { $("setup").hidden = false; return; }

  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  var rows = [];
  var filter = "pending";
  var query = "";
  var busy = {};
  var drafts = {};

  function isHttps(u) { return typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u); }
  function isArt(u) { return typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i.test(u); }
  function safeColor(c) { return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#8b8d98"; }
  function fmtDate(s) {
    var d = new Date(s);
    if (isNaN(d)) return "";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) + ", " +
      d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  // ---- login ---------------------------------------------------------------
  function showLogin() { $("login").hidden = false; $("app").hidden = true; }
  function showApp(email) { $("login").hidden = true; $("app").hidden = false; $("whoami").textContent = email || ""; }

  $("login").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = $("loginbtn");
    btn.disabled = true;
    $("loginerr").textContent = "";
    sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value })
      .then(function (r) {
        if (r.error) { $("loginerr").textContent = "That email or password didn't work."; return; }
        $("password").value = "";
        return start(r.data.user && r.data.user.email);
      })
      .catch(function () { $("loginerr").textContent = "Couldn't reach the server. Try again."; })
      .then(function () { btn.disabled = false; });
  });
  $("logout").addEventListener("click", function () {
    sb.auth.signOut().then(function () { rows = []; showLogin(); });
  });
  $("refresh").addEventListener("click", function () { load(); });

  // ---- loading ---------------------------------------------------------------
  function load() {
    $("err").textContent = "";
    return sb.from("messages").select("*").order("created_at", { ascending: false }).limit(1000)
      .then(function (r) {
        if (r.error) throw r.error;
        rows = r.data || [];
        render();
      })
      .catch(function () {
        $("err").textContent = "Couldn't load messages. Check you're logged in with the admin email and try Refresh.";
      });
  }

  function start(email) {
    showApp(email);
    return load().then(function () {
      var anyApproved = rows.some(function (m) { return m.status === "approved"; });
      // A non-admin login gets no rows at all from the database. Say so instead of showing an empty queue.
      if (!rows.length && !$("err").textContent) {
        $("err").textContent = "No messages yet. If you expect some, check this login's email is the one you put in schema.sql.";
      }
      return anyApproved;
    });
  }

  // ---- actions -----------------------------------------------------------------
  function setStatus(m, status) {
    if (busy[m.id]) return;
    busy[m.id] = true;
    render();
    $("err").textContent = "";
    sb.from("messages")
      .update({ status: status, reviewed_at: new Date().toISOString() })
      .eq("id", m.id)
      .select("id,status")
      .then(function (r) {
        if (r.error) throw r.error;
        if (!r.data || !r.data.length) throw new Error("not allowed");
        m.status = status;
        m.reviewed_at = new Date().toISOString();
      })
      .catch(function () {
        $("err").textContent = "That change didn't save. You may have been logged out. Refresh and try again.";
      })
      .then(function () { delete busy[m.id]; render(); });
  }

  function saveReply(m, text) {
    if (busy[m.id]) return;
    busy[m.id] = true;
    render();
    $("err").textContent = "";
    var when = new Date().toISOString();
    sb.from("messages")
      .update({ dev_reply: text || null, replied_at: text ? when : null })
      .eq("id", m.id)
      .select("id")
      .then(function (r) {
        if (r.error) throw r.error;
        if (!r.data || !r.data.length) throw new Error("not allowed");
        m.dev_reply = text || null;
        m.replied_at = text ? when : null;
        delete drafts[m.id];
      })
      .catch(function () {
        $("err").textContent = "The reply didn't save. Make sure you ran the latest schema.sql in Supabase, and that you are still logged in.";
      })
      .then(function () { delete busy[m.id]; render(); });
  }

  // ---- display ---------------------------------------------------------------------
  function matches(m) {
    if (filter !== "all" && m.status !== filter) return false;
    if (!query) return true;
    var hay = [m.to_name, m.body, m.song_title, m.song_artist, m.flag_reason, m.dev_reply].map(function (x) { return String(x || ""); }).join(" ").toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  function songLine(m) {
    if (!m.song_title && !isHttps(m.song_link)) return null;
    var wrap = el("div", "song");
    if (isArt(m.song_art)) {
      var img = el("img", "cover"); img.src = m.song_art; img.alt = ""; img.loading = "lazy";
      wrap.appendChild(img);
    } else {
      wrap.appendChild(el("div", "nocover"));
    }
    var info = el("div", "info");
    info.appendChild(el("span", "name", m.song_title ? String(m.song_title) : "Song link"));
    if (m.song_artist) info.appendChild(el("span", "sub", String(m.song_artist)));
    if (isHttps(m.song_link)) {
      var a = el("a", null, "Open link");
      a.href = m.song_link; a.target = "_blank"; a.rel = "noopener noreferrer";
      info.appendChild(a);
    }
    wrap.appendChild(info);
    return wrap;
  }

  function button(label, cls, onClick, disabled) {
    var b = el("button", "btn" + (cls ? " " + cls : ""), label);
    b.type = "button";
    b.disabled = !!disabled;
    b.addEventListener("click", onClick);
    return b;
  }

  function render() {
    var counts = { pending: 0, approved: 0, hidden: 0, all: rows.length };
    rows.forEach(function (m) { if (counts[m.status] !== undefined) counts[m.status]++; });
    ["pending", "approved", "hidden", "all"].forEach(function (k) { $("n-" + k).textContent = counts[k]; });

    var list = rows.filter(matches);
    var box = $("queue");
    box.replaceChildren();

    if (!list.length) {
      var msg = filter === "pending" && !query ? "Nothing waiting. New risky messages will show up here." : "Nothing here.";
      box.appendChild(el("div", "empty", msg));
      return;
    }

    list.forEach(function (m) {
      var row = el("article", "row");
      var chip = el("div", "chip"); chip.style.background = safeColor(m.color);
      var body = el("div", "body");

      var head = el("div", "rhead");
      head.appendChild(el("span", null, "To " + (m.to_name || "someone")));
      var right = el("span");
      right.appendChild(el("span", "badge " + m.status, m.status === "pending" ? "Needs review" : m.status === "approved" ? "Live" : "Hidden"));
      right.appendChild(document.createTextNode(" " + fmtDate(m.created_at)));
      head.appendChild(right);
      body.appendChild(head);

      if (m.flag_reason) {
        body.appendChild(el("p", "flag" + (/^Worrying/.test(m.flag_reason) ? " worry" : ""), "Flagged: " + m.flag_reason));
      }
      body.appendChild(el("p", "rtext", String(m.body || "")));
      var s = songLine(m);
      if (s) body.appendChild(s);

      var dis = !!busy[m.id];
      var rbox = el("div", "replybox");
      var ta = el("textarea");
      ta.maxLength = 300; ta.rows = 2;
      ta.placeholder = "Reply as the dev. It shows under this message on the wall.";
      ta.setAttribute("aria-label", "Reply to this message");
      ta.value = drafts[m.id] !== undefined ? drafts[m.id] : (m.dev_reply || "");
      ta.disabled = dis;
      ta.addEventListener("input", function () { drafts[m.id] = ta.value; });
      rbox.appendChild(ta);
      rbox.appendChild(button(m.dev_reply ? "Update reply" : "Send reply", "", function () { saveReply(m, ta.value.trim()); }, dis));
      body.appendChild(rbox);

      var acts = el("div", "actions");
      if (m.status === "pending") {
        acts.appendChild(button("Approve", "ok", function () { setStatus(m, "approved"); }, dis));
        acts.appendChild(button("Hide", "", function () { setStatus(m, "hidden"); }, dis));
      } else if (m.status === "approved") {
        acts.appendChild(button("Hide", "", function () { setStatus(m, "hidden"); }, dis));
      } else {
        acts.appendChild(button("Approve", "ok", function () { setStatus(m, "approved"); }, dis));
      }
      body.appendChild(acts);

      row.appendChild(chip); row.appendChild(body);
      box.appendChild(row);
    });
  }

  document.querySelectorAll(".tab[data-f]").forEach(function (b) {
    b.addEventListener("click", function () {
      filter = b.getAttribute("data-f");
      document.querySelectorAll(".tab[data-f]").forEach(function (x) {
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      render();
    });
  });
  $("q").addEventListener("input", function () { query = $("q").value.trim().toLowerCase(); render(); });

  // ---- start ------------------------------------------------------------------------
  sb.auth.getSession().then(function (r) {
    var s = r.data && r.data.session;
    if (s) start(s.user && s.user.email); else showLogin();
  }).catch(showLogin);

  // Check for new flagged messages while the page is open.
  setInterval(function () { var a = document.activeElement; if (!$("app").hidden && !(a && a.tagName === "TEXTAREA")) load(); }, 60000);
})();
