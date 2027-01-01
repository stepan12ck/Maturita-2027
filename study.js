(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    L = localStorage,
    esc = (x) =>
      String(x ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      ),
    plain = (s) =>
      String(s ?? "")
        .replace(/\*\*|#/g, "")
        .trim(),
    norm = (s) =>
      String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const tabs = {
      plan: "Dnes",
      find: "Hledat",
      exam: "Zkouška",
      stats: "Výsledky",
      voice: "Poslech",
      backup: "Zálohy",
      cloud: "Účet",
      team: "Třída",
    },
    subjects = {
      cs: "Čeština",
      oral: "Odborné",
      prac: "Praktická",
      en: "Angličtina",
    };
  const button = (id, label, on = false) =>
      '<button type="button" data-do="' +
      esc(id) +
      '" class="' +
      (on ? "on" : "") +
      '">' +
      esc(label) +
      "</button>",
    row = (...items) => '<div class="row27">' + items.join("") + "</div>",
    options = (map, v) =>
      Object.entries(map)
        .map(
          ([k, l]) =>
            '<option value="' +
            esc(k) +
            '" ' +
            (k === v ? "selected" : "") +
            ">" +
            esc(l) +
            "</option>",
        )
        .join("");
  const dialog = document.createElement("dialog"),
    open = document.createElement("button");
  dialog.className = "m27";
  dialog.setAttribute("aria-label", "Moje studium");
  dialog.innerHTML =
    '<header><div class="row27"><h2 style="flex:1">Moje studium</h2><span id="exit27"></span>' +
    button("close", "Zavřít ×") +
    '</div><nav></nav><div id="msg" role="status"></div></header><section id="pane27"></section>';
  open.id = "m27open";
  open.textContent = "Studium";
  open.hidden = true;
  document.body.append(dialog, open);
  let api,
    ctx,
    topics = [],
    profile,
    extra,
    tab = "plan",
    selected,
    selection = "",
    pending,
    exam,
    rec,
    playing,
    quiz,
    spoken = "",
    query = "",
    group = "",
    stars = false,
    lastActive = Date.now(),
    tick = Date.now(),
    community = [],
    server;
  const hubKey = "maturita-hub-v1",
    bookKey = "maturita-app-v1",
    own = "studium-v2";
  const suffix = () => (profile ? "::u::" + profile : ""),
    key = (k) => k + suffix(),
    read = (k, fallback) => {
      try {
        return JSON.parse(L.getItem(key(k))) ?? fallback;
      } catch {
        return fallback;
      }
    };
  const date = (d = 0) => {
    let x = new Date();
    x.setDate(x.getDate() + d);
    return api.date(x);
  };
  function notice(t) {
    $("msg").textContent = t;
  }
  function save() {
    try {
      L.setItem(key(own), JSON.stringify(extra));
    } catch {
      window.dispatchEvent(new Event("storage-full"));
      throw Error("Chybí místo pro uložení dat.");
    }
  }
  const initial = () => ({
    stars: {},
    seconds: {},
    attempts: [],
    miss: {},
    deadlines: {},
    minutes: 45,
    level: "Běžná",
    log: [],
  });
  function current() {
    return topics.find((t) => t.key === selected) || topics[0];
  }
  function more(t) {
    return community
      .filter((x) => x.kind === "lesson" && x.topic === t.key)
      .map((x) => x.body)
      .join("\n");
  }
  function text(t) {
    return [
      t.title,
      ...t.bullets,
      ...t.terms.map((x) => x.term + " — " + x.def),
      more(t),
    ]
      .filter(Boolean)
      .map(plain)
      .join("\n\n");
  }
  function note(t) {
    let x = ctx.hub.data.notes[t.key];
    return [
      typeof x === "string" ? x : "",
      ...ctx
        .books()
        .notes.filter((n) => t.kind === "cs" && n.bookId === t.id)
        .map((n) => n.text || n.content),
    ]
      .filter(Boolean)
      .join("\n");
  }
  const target = (t) => ({ sec: t.kind, page: "detail", id: t.id });
  function entries() {
    return topics.map((t) => ({
      title: t.title,
      nav: target(t),
      sub: subjects[t.kind] + " · otázky, pojmy a poznámky",
      content: [
        text(t),
        note(t),
        JSON.stringify(api.details(t)?.quiz || []),
      ].join(" "),
    }));
  }
  function clearSession() {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("m27-session:") || key.startsWith("m27-login-temp") ||
          ["m27-online", "m27-welcome", "maturita-session-v1"].includes(key))
        sessionStorage.removeItem(key);
    }
  }
  // Keep the current tab on refresh, including the reload after online sign-in.
  // Never reuse a previous visit's guest choice or a copied tab's credentials.
  function resumeSession() {
    L.removeItem("maturita-session-v1");
    const navigation = performance.getEntriesByType?.("navigation")[0];
    if (navigation?.type === "navigate" || (!navigation && performance.navigation?.type === 0)) {
      clearSession();
      return;
    }
    const name = sessionStorage.getItem("m27-online");
    if (!name) return sessionStorage.getItem("maturita-session-v1");
    try {
      const session = JSON.parse(sessionStorage.getItem("m27-session:" + name));
      if (session?.user?.id && name === "online:" + session.user.id && session.refresh_token)
        return name;
    } catch {}
    clearSession();
  }
  let leaving = false;
  async function endSession() {
    if (leaving) return false;
    leaving = true;
    try {
      if (server && !(await server.signOut())) return false;
      if (dialog.open) dialog.close();
      server?.disconnect();
      server = null;
      clearSession();
      history.replaceState(null, "", location.pathname + location.search);
      $("pane27").replaceChildren();
      $("exit27").replaceChildren();
      dialog.querySelector("nav").replaceChildren();
      notice("");
      return true;
    } finally {
      leaving = false;
    }
  }
  function online() {
    server?.disconnect();
    server = window.M27cloud({
      profile: "entry",
      notice,
      refresh: () => {},
      lessons: () => {},
      topics,
      esc,
      row,
      button,
      entry: true,
    });
    tab = "login";
    dialog.querySelector("nav").innerHTML = "";
    notice("");
    $("pane27").innerHTML = server.view("cloud", topics[0]);
    dialog.showModal();
  }
  function start(a) {
    api = a;
    topics = a.topics();
    topics.forEach((t) => {
      t.search = norm(JSON.stringify(api.details(t)) + " " + text(t));
    });
  }
  function connect(c) {
    ctx = c;
    if (profile !== c.user || !extra) {
      profile = c.user;
      extra = { ...initial(), ...read(own, {}) };
      exam = quiz = pending = null;
      community = [];
      query = selection = "";
      selected = null;
      stars = false;
      server?.disconnect();
      server = window.M27cloud?.({
        profile,
        snapshot,
        preview,
        restore,
        validate,
        note,
        score: c.score,
        notice,
        refresh: () => {
          if (dialog.open && ["team", "cloud"].includes(tab)) render();
        },
        lessons: (x) => (community = x),
        topics,
        esc,
        row,
        button,
      });
      lastActive = tick = Date.now();
    }
    const t = topics.find((t) => t.id === c.nav.id && t.kind === c.nav.sec);
    if (t) selected = t.key;
    open.hidden = !!$("shelf");
    shelf();
    return () => {};
  }
  new MutationObserver(() => {
    if (ctx && document.querySelector(".login-page")) {
      open.hidden = true;
      if (dialog.open) dialog.close();
      server?.disconnect();
      profile = undefined;
      ctx = null;
    }
  }).observe($("root"), { childList: true });
  function shelf() {
    if (!$("shelf") || !ctx) return;
    let n = topics.filter((t) => ctx.hub.statusOf(t.key) === "umím").length;
    $("shelf").innerHTML =
      '<div style="display:grid;gap:2px"><b>MOJE STUDIUM</b><small id="syncHome">' +
      esc(server?.status || "Místní režim") +
      "</small><strong>" +
      n +
      " / " +
      topics.length +
      " témat zvládnuto</strong><small>" +
      Object.values(extra.stars).filter(Boolean).length +
      " oblíbených · " +
      Math.floor((extra.seconds[date()] || 0) / 60) +
      " min dnes</small></div>" +
      row(
        button("plan", "Dnešní plán", true),
        button("exam", "Zkouška"),
        button("team", "Třída"),
        button("cloud", "Účet a zálohy"),
      );
  }
  function cards(ts) {
    return (
      ts
        .map(
          (t) =>
            "<article><h4>" +
            subjects[t.kind] +
            " · " +
            esc(ctx.hub.statusOf(t.key)) +
            "</h4><h3>" +
            esc(t.title) +
            "</h3>" +
            row(
              button("go:" + t.key, "Otevřít", true),
              button("read:" + t.key, "Soustředění"),
              button(
                "star:" + t.key,
                extra.stars[t.key] ? "★ Oblíbené" : "☆ Uložit",
              ),
              button("try:" + t.key, "Test"),
            ) +
            "</article>",
        )
        .join("") || "<p>Žádné odpovídající téma.</p>"
    );
  }
  function priority(t) {
    let h = ctx.hub.data,
      p = h.quizBest[t.key],
      over = Object.entries(h.srs).filter(
        ([k, v]) => k.startsWith(t.key + ":") && v.due <= Date.now(),
      ).length;
    return (
      (ctx.hub.statusOf(t.key) === "umím" ? 0 : 50) +
      (p == null ? 10 : (100 - p) / 2) +
      Math.min(50, (extra.miss[t.key] || 0) * 8 + over * 5) +
      (extra.stars[t.key] ? 4 : 0)
    );
  }
  function plan() {
    let tasks = [],
      lines = [],
      mins = Math.max(10, Math.min(360, +extra.minutes || 45));
    for (let [k, label] of Object.entries(subjects)) {
      let end =
        extra.deadlines[k] ||
        ctx.hub.data.prefs.exam[k] ||
        (k === "cs" ? ctx.books().examDate : null) ||
        {
          cs: "2027-04-05",
          en: "2027-04-06",
          oral: "2027-05-24",
          prac: "2027-04-16",
        }[k];
      let days = Math.max(
          1,
          Math.round((Date.parse(end) - Date.parse(date())) / 86400000),
        ),
        pool = topics
          .filter((t) => t.kind === k && ctx.hub.statusOf(t.key) !== "umím")
          .sort((a, b) => priority(b) - priority(a)),
        count = Math.ceil(pool.length / days);
      lines.push(
        "<label>" +
          label +
          " · " +
          pool.length +
          ' zbývá<input type="date" data-day="' +
          k +
          '" value="' +
          esc(end) +
          '"><small>' +
          count +
          " " +
          (count === 1 ? "téma" : count > 1 && count < 5 ? "témata" : "témat") +
          " denně · " +
          days +
          " " +
          (days === 1 ? "den" : days < 5 ? "dny" : "dní") +
          " včetně dneška</small></label>",
      );
      pool
        .slice(0, count)
        .forEach((t, i) =>
          tasks.push({ t, rank: priority(t) + 100 / days - i * 12 }),
        );
    }
    tasks.sort((a, b) => b.rank - a.rank);
    let weak = topics
      .filter((t) => extra.miss[t.key] || ctx.hub.data.quizBest[t.key] < 70)
      .sort((a, b) => priority(b) - priority(a))[0];
    if (weak) tasks = [{ t: weak }, ...tasks.filter((x) => x.t !== weak)];
    let list = tasks.slice(0, Math.floor(mins / 10)).map((x) => x.t);
    if (!list.length)
      list = [...topics].sort((a, b) => priority(b) - priority(a)).slice(0, 3);
    return (
      '<h3>Co se učit dnes</h3><div class="grid27">' +
      lines.join("") +
      '</div><label>Kolik máš minut? <input id="minutes" type="number" min="10" max="360" value="' +
      mins +
      '"></label><p>Počítám přibližně ' +
      Math.round(mins / list.length) +
      " min na téma. " +
      (weak ? "Nejdřív zopakuj chyby. " : "") +
      (tasks.length > list.length
        ? "Pro splnění dnešního tempa zbývá ještě " +
          (tasks.length - list.length) +
          " témat."
        : "") +
      " Termíny si uprav podle svého rozpisu.</p>" +
      cards(list)
    );
  }
  function findList() {
    let words = norm(query).trim().split(/\s+/);
    return cards(
      topics.filter(
        (t) =>
          (!group || group === t.kind) &&
          (!stars || extra.stars[t.key]) &&
          words.every(
            (w) =>
              t.search.includes(w) || norm(note(t) + " " + more(t)).includes(w),
          ),
      ),
    );
  }
  function find() {
    return (
      '<input id="query" aria-label="Hledání v učivu" placeholder="Hledej v učivu, testech a poznámkách…" value="' +
      esc(query) +
      '">' +
      row(
        '<select id="group" aria-label="Předmět">' +
          options({ "": "Všechny předměty", ...subjects }, group) +
          "</select>",
        button("stars", "★ Oblíbené", stars),
      ) +
      '<div id="results" style="display:grid;gap:10px">' +
      findList() +
      "</div>"
    );
  }
  function reader() {
    let t = current();
    return (
      "<h4>" +
      subjects[t.kind] +
      " · přehled k opakování</h4>" +
      row(
        button("star:" + t.key, extra.stars[t.key] ? "★ Oblíbené" : "☆ Uložit"),
        button("voice", "Poslech"),
        button("try:" + t.key, "Test"),
        button("go:" + t.key, "Celá látka"),
      ) +
      '<div class="read27" id="reading">' +
      esc(text(t)) +
      "</div>" +
      row(
        button("explain", "Vysvětlit výběr pomocí AI"),
        button("know", "Umím"),
        button("report", "Nahlásit chybu"),
      ) +
      '<p id="feedback"></p>'
    );
  }
  function stats() {
    const h = ctx.hub.data,
      history = Object.entries(h.history)
        .flatMap(([k, x]) => x.map((r) => ({ ...r, k })))
        .concat(
          ctx
            .books()
            .testResults.filter((x) => x.total)
            .map((x) => ({
              at: x.at,
              pct: (x.correct * 100) / x.total,
              k: "cs:" + x.bookId,
            })),
        );
    const avg = (a) =>
      a.length ? Math.round(a.reduce((s, x) => s + x.pct, 0) / a.length) : 0;
    let days = new Set([
      ...Object.keys(extra.seconds).filter((d) => extra.seconds[d] > 0),
      ...Object.keys(h.activity),
      ...ctx
        .books()
        .activity.filter((x) => x.at)
        .map((x) => api.date(new Date(x.at))),
    ]);
    let streak = 0,
      offset = days.has(date()) ? 0 : 1;
    while (days.has(date(-offset - streak))) streak++;
    let done = topics.filter((t) => ctx.hub.statusOf(t.key) === "umím").length,
      weak = topics
        .filter(
          (t) =>
            extra.miss[t.key] ||
            history.some((x) => x.k === t.key && x.pct < 75),
        )
        .sort((a, b) => priority(b) - priority(a));
    let week = (i) =>
      history.filter((x) => {
        let day = api.date(new Date(x.at));
        return day >= date(-6 - i * 7) && day <= date(-i * 7);
      });
    let bar = (label, a) =>
      "<div>" +
      esc(label) +
      " · " +
      (a.length ? avg(a) + " % (" + a.length + " testů)" : "bez testů") +
      '<progress max="100" value="' +
      avg(a) +
      '"></progress></div>';
    return (
      '<div class="grid27">' +
      [
        [
          Math.floor(
            Object.values(extra.seconds).reduce((a, b) => a + b, 0) / 60,
          ) + " min",
          "Aktivní studium",
        ],
        [streak, "Dní v řadě"],
        [
          history.length
            ? Math.round(((100 * done) / topics.length + avg(history)) / 2) +
              " %"
            : "—",
          "Odhad připravenosti",
        ],
      ]
        .map(([n, l]) => '<div class="stat27"><b>' + n + "</b>" + l + "</div>")
        .join("") +
      "</div><p>Odhad je průměr podílu zvládnutých témat a úspěšnosti v testech. Čas se měří od této aktualizace při aktivitě na stránce.</p><h3>Úspěšnost po týdnech</h3>" +
      [3, 2, 1, 0]
        .map((i) => bar(date(-6 - i * 7) + " až " + date(-i * 7), week(i)))
        .join("") +
      "<h3>Poslední ústní zkoušky</h3>" +
      extra.attempts
        .slice(-5)
        .reverse()
        .map(
          (x) =>
            "<p>" + esc(x.title + " · " + x.day + " · " + x.result) + "</p>",
        )
        .join("") +
      "<h3>Slabší témata</h3>" +
      cards(weak.slice(0, 5))
    );
  }

  const allowed = (k) =>
    [hubKey, bookKey, own, "anno-colors"].includes(k) ||
    /^(reader-|unclear-v1-|chapter:|maturita_lit_note_v1_)[\w:.-]+$/.test(k);
  function snapshot() {
    let data = {};
    for (let k of Object.keys(L)) {
      if (!k.endsWith(suffix())) continue;
      let name = k.slice(0, k.length - suffix().length);
      if (!allowed(name) || name.includes("::u::")) continue;
      data[name] = [hubKey, bookKey, own].includes(name)
        ? JSON.parse(L.getItem(k))
        : L.getItem(k);
    }
    return {
      format: "maturita-4d",
      version: 2,
      at: new Date().toISOString(),
      data,
    };
  }
  function download() {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot())], { type: "application/json" }),
    );
    a.download = "Maturita-4D-v2-" + date() + "-" + Date.now() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
  function validate(input) {
    let x = JSON.parse(input, (k, v) => {
      if (["__proto__", "prototype", "constructor"].includes(k))
        throw Error("Nepovolený klíč");
      return v;
    });
    if (!obj(x)) throw Error();
    let data =
      x.format === "maturita-4d" && x.version === 2
        ? x.data
        : obj(x.statuses) && Array.isArray(x.notes)
          ? { [bookKey]: x }
          : obj(x.done) && obj(x.prefs)
            ? { [hubKey]: x }
            : null;
    if (!obj(data) || (!data[hubKey] && !data[bookKey])) throw Error();
    if (data[hubKey]?.recent?.some((x) => !x || typeof x.key !== "string"))
      throw Error();
    if (data[bookKey]?.notes?.some((x) => !obj(x))) throw Error();
    if (data[own]) {
      if (
        Object.values(data[own].seconds || {}).some(
          (x) => !Number.isFinite(x) || x < 0,
        )
      )
        throw Error();
      if (data[own].attempts?.some((x) => !x || typeof x.title !== "string"))
        throw Error();
    }
    if (
      Object.values(data[hubKey]?.srs || {}).some(
        (x) => !obj(x) || !Number.isFinite(x.box),
      )
    )
      throw Error();
    for (let [k, v] of Object.entries(data)) {
      if (!allowed(k) || k.includes("::u::")) throw Error();
      let ref =
        k === hubKey
          ? ctx.hub.data
          : k === bookKey
            ? ctx.books()
            : k === own
              ? initial()
              : null;
      if (!ref) {
        if (typeof v !== "string") throw Error();
        continue;
      }
      if (
        !obj(v) ||
        (k === hubKey && (!obj(v.done) || !obj(v.prefs))) ||
        (k === bookKey && (!obj(v.statuses) || !Array.isArray(v.notes)))
      )
        throw Error();
      for (let [a, b] of Object.entries(ref))
        if (
          a in v &&
          ((Array.isArray(b) && !Array.isArray(v[a])) || (obj(b) && !obj(v[a])))
        )
          throw Error();
    }
    for (let list of Object.values(data[hubKey]?.history || {}))
      if (!Array.isArray(list) || list.some((x) => !Number.isFinite(x?.pct)))
        throw Error();
    return data;
  }
  function merged(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      let seen = new Set();
      return a.concat(b).filter((x) => {
        let k = JSON.stringify(x);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (obj(a) && obj(b)) {
      let out = { ...a };
      for (let k of Object.keys(b)) out[k] = merged(a[k], b[k]);
      return out;
    }
    return a == null || a === "" ? b : a;
  }
  function restore(data, merge = false, remote = false) {
    let before = snapshot().data,
      out = merge ? merged(before, data) : { ...before, ...data };
    if (!merge && data[hubKey] && data[bookKey]) out = data;
    let keys = new Set([...Object.keys(before), ...Object.keys(out)]);
    function write(d) {
      for (let k of keys)
        if (allowed(k)) {
          if (!(k in d)) L.removeItem(key(k));
          else
            L.setItem(
              key(k),
              typeof d[k] === "string" ? d[k] : JSON.stringify(d[k]),
            );
        }
    }
    try {
      write(out);
    } catch (e) {
      write(before);
      throw e;
    }
    if (!remote) server?.changed();
    location.reload();
  }
  function preview(str, remote = false) {
    try {
      let data = validate(str);
      pending = { data, remote };
      show("backup");
    } catch {
      pending = null;
      show("backup");
      notice("Neplatná nebo nekompatibilní záloha. Data zůstala beze změny.");
    }
  }
  function counts(d) {
    return [
      Object.keys(d[hubKey]?.done || {}).filter((k) => d[hubKey].done[k])
        .length +
        Object.values(d[bookKey]?.statuses || {}).filter((x) => x === "naučeno")
          .length,
      (d[bookKey]?.notes || []).length +
        Object.values(d[hubKey]?.notes || {}).filter(Boolean).length,
    ].join(" / ");
  }
  function backup() {
    return (
      "<h3>Jedna záloha pro všechny předměty</h3><p>Zahrnuje studijní pokrok, kresby, poznámky, vlastní kód, výsledky a plán. Hesla, AI klíče, konverzace a nahrávky se nepřenášejí.</p>" +
      row(
        button("download", "Stáhnout zálohu", true),
        button("import", "Vybrat soubor"),
      ) +
      '<input hidden style="display:none" type="file" id="file27" accept=".json">' +
      (pending
        ? "<article><h3>Kontrola před obnovou</h3><p>" +
          (pending.data[hubKey] && pending.data[bookKey]
            ? "Všechny předměty"
            : pending.data[hubKey]
              ? "Starší záloha studijního centra"
              : "Starší záloha literatury") +
          " · zvládnutá témata / poznámky\nNyní " +
          counts(snapshot().data) +
          "\nPříchozí " +
          counts(pending.data) +
          "</p><p>Při sloučení mají místní hodnoty přednost a seznamy se doplní. Nahrazení přepíše data uvedených předmětů. Před změnou si stáhni kopii.</p>" +
          row(
            button("merge", "Sloučit"),
            button("replace", "Nahradit"),
            button("cancel", "Zrušit"),
          ) +
          "</article>"
        : "")
    );
  }
  function take(pool, n) {
    let x = [...pool];
    for (let i = x.length - 1; i > 0; i--) {
      let j = Math.floor(Math.random() * (i + 1));
      [x[i], x[j]] = [x[j], x[i]];
    }
    return x.slice(0, n);
  }
  function test(t) {
    let pool = t.terms.filter((x) => x.term && x.def);
    let all = topics.filter((a) => a.kind === t.kind).flatMap((a) => a.terms);
    let qs = take(pool, 5).map((x) => ({
      q: x.term,
      correct: x.def,
      opts: take(
        [
          x.def,
          ...take(
            [...new Set(all.map((y) => y.def).filter((d) => d && d !== x.def))],
            3,
          ),
        ],
        4,
      ),
    }));
    if (!qs.length) throw Error("U tohoto tématu chybí pojmy.");
    quiz = { qs, i: 0, ok: 0, t };
    show("quiz");
  }
  function testing() {
    let q = quiz.qs[quiz.i];
    return (
      "<h4>" +
      esc(quiz.t.title) +
      " · " +
      (quiz.i + 1) +
      " / " +
      quiz.qs.length +
      "</h4><h3>" +
      esc(q.q) +
      "</h3>" +
      q.opts.map((o, i) => button("answer:" + i, plain(o))).join("") +
      '<p id="verdict"></p>'
    );
  }
  function answer(i) {
    let q = quiz.qs[quiz.i];
    if (quiz.answered) return;
    quiz.answered = true;
    let good = q.opts[i] === q.correct,
      k = quiz.t.key;
    if (good) quiz.ok++;
    else extra.miss[k] = (extra.miss[k] || 0) + 1;
    ctx.hub.review(k + ":" + q.q, good);
    save();
    $("pane27")
      .querySelectorAll("button")
      .forEach((x) => (x.disabled = true));
    $("verdict").textContent = good
      ? "Správně!"
      : "Správná odpověď: " + plain(q.correct);
    if (quiz.i === quiz.qs.length - 1) {
      let pct = Math.round((100 * quiz.ok) / quiz.qs.length);
      ctx.hub.saveQuiz(k, pct, "Studium");
      if (pct === 100) {
        extra.miss[k] = 0;
        save();
      }
      $("pane27").insertAdjacentHTML(
        "beforeend",
        "<h3>Výsledek " +
          pct +
          " %</h3>" +
          row(
            button("read:" + k, "Zopakovat látku"),
            button("stats", "Výsledky"),
          ),
      );
    } else
      $("pane27").insertAdjacentHTML(
        "beforeend",
        button("next", "Další otázka", true),
      );
  }
  const levels = {
    Lehká: "Dej nápovědu a ptej se na základy.",
    Běžná: "Požaduj vysvětlení na příkladu.",
    Přísná:
      "Prověř přesnost pojmů, výjimky a souvislosti jako přísný zkoušející.",
  };
  function exams() {
    if (!exam)
      return (
        '<h3>Ústní maturita nanečisto</h3><label>Předmět <select id="subject">' +
        options({ "": "Náhodný předmět", ...subjects }, current().kind) +
        '</select></label><label>Náročnost <select id="level">' +
        options(
          Object.fromEntries(Object.keys(levels).map((x) => [x, x])),
          extra.level,
        ) +
        '</select></label><div class="grid27"><label>Příprava v minutách<input id="prep" type="number" min="0" max="60" value="15"></label><label>Odpověď v minutách<input id="duration" type="number" min="1" max="60" value="15"></label></div>' +
        row(
          button("draw", "Vylosovat otázku", true),
          button("here", "Zkusit vybrané téma"),
        ) +
        "<p>Vybráno: " +
        esc(current().title) +
        ". AI dostane text odpovědi a učivo až po kliknutí na tlačítko AI. Používá nastavení Maturiťáka a může čerpat limit poskytovatele. Diktování může zpracovat služba prohlížeče.</p>"
      );
    let e = exam;
    return (
      "<h4>" +
      esc(e.level + " · " + subjects[e.t.kind]) +
      "</h4><h3>" +
      esc(e.t.title) +
      '</h3><strong id="clock"></strong><p>' +
      esc(e.t.bullets.join("\n")) +
      "</p>" +
      (e.prep
        ? button("begin", "Začít odpovídat", true)
        : '<label>Moje odpověď<textarea id="reply">' +
          esc(e.reply) +
          "</textarea></label>" +
          row(
            button("dictate", "Diktovat / zastavit"),
            button("follow", "AI · doplňující otázka"),
            button("grade", "AI · oznámkovat", true),
            button("local", "Kontrola bez AI"),
          ) +
          '<p id="feedback">' +
          esc(e.feedback) +
          "</p>" +
          row(button("speak", "Přečíst nahlas"), button("stop", "Zastavit"))) +
      button("reset", "Ukončit zkoušku")
    );
  }
  function begin() {
    exam.prep = false;
    exam.end = Date.now() + exam.duration * 60000;
    render();
  }
  function clock() {
    if (!exam || tab !== "exam" || !$("clock") || !dialog.open) return;
    let n = Math.max(0, Math.ceil((exam.end - Date.now()) / 1000));
    if (!n && exam.prep) return begin();
    $("clock").textContent = n
      ? (exam.prep ? "Příprava " : "Odpověď ") +
        Math.floor(n / 60) +
        ":" +
        String(n % 60).padStart(2, "0")
      : "Čas vypršel · odpověď můžeš dokončit";
  }
  function dictate() {
    if (rec) {
      rec.stop();
      return;
    }
    let R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R)
      throw Error(
        "Tento prohlížeč nepodporuje diktování. Odpověď můžeš napsat.",
      );
    let e = exam;
    rec = new R();
    rec.lang = e.t.kind === "en" ? "en-GB" : "cs-CZ";
    rec.continuous = true;
    rec.onresult = (x) => {
      if (exam !== e || !$("reply")) return;
      for (let i = x.resultIndex; i < x.results.length; i++)
        if (x.results[i].isFinal) e.reply += " " + x.results[i][0].transcript;
      $("reply").value = e.reply;
    };
    rec.onerror = () =>
      notice("Diktování se nepodařilo. Zkontroluj oprávnění mikrofonu.");
    rec.onend = () => {
      rec = null;
      if ($("msg").textContent === "Poslouchám…") notice("");
    };
    rec.start();
    notice("Poslouchám…");
  }
  async function tutor(action) {
    let e = exam,
      t = action === "explain" ? current() : e.t;
    if (action !== "explain" && !e.reply.trim())
      throw Error("Nejdřív odpověz vlastními slovy.");
    let task =
      action === "explain"
        ? "Vysvětli jednoduše na příkladu: " +
          (selection || text(t).slice(0, 1300))
        : levels[e.level] +
          " " +
          (action === "follow"
            ? "Polož jednu doplňující otázku podle odpovědi."
            : "Ohodnoť odpověď známkou 1–5 (1 je nejlepší), vysvětli chyby i silné stránky a doporuč co procvičit.") +
          " Dosavadní rozhovor: " +
          e.dialog.slice(-3500) +
          " Odpověď: " +
          e.reply.slice(0, 6000);
    let result;
    if (action === "local") {
      let missing = t.terms
        .filter((x) => !norm(e.reply).includes(norm(x.term)))
        .slice(0, 5);
      result =
        "Porovnej svoji odpověď s těmito body. Kontrola slov neposuzuje správnost.\n" +
        (missing.length ? missing : t.terms.slice(0, 3))
          .map((x) => x.term + " — " + x.def)
          .join("\n");
    } else {
      notice("Maturiťák přemýšlí…");
      result = await api.ai(
        "Téma: " +
          t.title +
          ". Učivo: " +
          text(t).slice(0, 4700) +
          "\n" +
          task +
          "\nSlabší místa z minulých testů: " +
          topics
            .filter((t) => extra.miss[t.key])
            .slice(0, 4)
            .map((t) => t.title)
            .join(", "),
      );
    }
    if (e !== exam || !$("feedback")) return;
    notice("");
    $("feedback").textContent = result;
    spoken = result;
    if (action === "explain") return;
    e.feedback = result;
    if (action === "follow") {
      e.dialog += "\n" + e.reply + "\n" + result;
      e.reply += " \n";
      if ($("reply")) $("reply").value = e.reply;
      api.read(result, "cs-CZ");
    }
    if (action === "grade") {
      extra.attempts.push({
        title: t.title,
        day: date(),
        result: result.slice(0, 900),
      });
      extra.attempts = extra.attempts.slice(-30);
      save();
    }
  }

  let audioURL, controller;
  const voices = {
    jirka: "Jirka",
    kasandra: "Kasandra",
    kasandra_v3: "Kasandra V3",
  };
  function listen() {
    return (
      '<h3>Poslech učiva</h3><select aria-label="Téma" id="track">' +
      options(
        Object.fromEntries(topics.map((t) => [t.key, t.title])),
        current().key,
      ) +
      '</select><select id="speaker" aria-label="Hlas">' +
      options(voices, L.getItem("voice-v1-cs")?.split(":")[1]) +
      "</select><p>Český hlas má asi 85 MB a společná část 17 MB před kompresí. Na mobilních datech můžeš místo toho použít hlas telefonu. Přehrávání na zamčené obrazovce záleží na prohlížeči.</p>" +
      row(
        button("generate", "Připravit přehrávač", true),
        button("native", "Hlas zařízení"),
        button("stop", "Zastavit"),
      ) +
      '<progress hidden id="progress27" max="100"></progress><audio id="audio27" controls></audio><p>Pro přehrávání na pozadí připravím zvukový záznam přehledu. Po zpracování stiskni přehrát.</p>'
    );
  }
  async function loadVoice(v) {
    if (!Object.hasOwn(voices, v) && v !== "base") throw Error("Neznámý hlas");
    let r = await fetch("./hlasy/" + v + ".js");
    if (!r.ok) throw Error("Chybí soubor hlasu.");
    let len = +r.headers.get("content-length"),
      reader = r.body.getReader(),
      data = [],
      bytes = 0;
    for (;;) {
      let x = await reader.read();
      if (x.done) break;
      data.push(x.value);
      bytes += x.value.length;
      let bar = $("progress27");
      if (bar) {
        bar.hidden = false;
        bar.value = len ? Math.min(100, (bytes * 100) / len) : 0;
        notice(
          "Načítám " +
            (voices[v] || "společné soubory") +
            " · " +
            Math.round(bytes / 1e6) +
            " MB",
        );
      }
    }
    return new Promise((ok, fail) => {
      let script = document.createElement("script");
      script.src = URL.createObjectURL(
        new Blob(data, { type: "text/javascript" }),
      );
      function clear() {
        delete window.maturitaVoice;
        URL.revokeObjectURL(script.src);
        script.remove();
      }
      window.maturitaVoice = (a) => {
        clear();
        ok(a);
      };
      script.onerror = () => {
        clear();
        fail(Error("Soubor hlasu nelze načíst."));
      };
      document.head.append(script);
    });
  }
  function wav(chunks) {
    let n = chunks.reduce((a, b) => a + b.length, 0),
      b = new ArrayBuffer(44 + n * 2),
      v = new DataView(b);
    for (let [i, s] of [
      [0, "RIFF"],
      [8, "WAVEfmt "],
      [36, "data"],
    ])
      for (let c of s) v.setUint8(i++, c.charCodeAt(0));
    for (let [i, x] of [
      [4, 36 + n * 2],
      [16, 16],
      [24, 22050],
      [28, 44100],
      [40, n * 2],
    ])
      v.setUint32(i, x, true);
    for (let [i, x] of [
      [20, 1],
      [22, 1],
      [32, 2],
      [34, 16],
    ])
      v.setUint16(i, x, true);
    let i = 44;
    for (let chunk of chunks)
      for (let f of chunk) {
        v.setInt16(i, Math.max(-1, Math.min(1, f)) * 32767, true);
        i += 2;
      }
    return new Blob([b], { type: "audio/wav" });
  }
  async function generate() {
    stop();
    let voice = $("speaker").value,
      context = new AudioContext(),
      chunks = [],
      parts = text(current()).match(/.{1,190}(?:\s+|$)|\S+/gu) || [],
      signal = (controller = new AbortController()).signal;
    try {
      for (let p of parts) {
        signal.throwIfAborted();
        let b = await api.voice(voice, p, 1, context, signal);
        signal.throwIfAborted();
        chunks.push(b.getChannelData(0));
        $("progress27").hidden = false;
        $("progress27").value = (chunks.length / parts.length) * 100;
        notice("Připravuji zvuk " + chunks.length + " / " + parts.length);
      }
      if (audioURL) URL.revokeObjectURL(audioURL);
      audioURL = URL.createObjectURL(wav(chunks));
      $("audio27").src = audioURL;
      if (navigator.mediaSession && window.MediaMetadata)
        navigator.mediaSession.metadata = new MediaMetadata({
          title: current().title,
          artist: "Maturita 2027",
        });
      notice("Hotovo. Spusť přehrávání.");
    } finally {
      context.close();
    }
  }
  function stop() {
    window.speechSynthesis?.cancel();
    controller?.abort();
    rec?.stop();
    api.stop();
    if ($("audio27")?.src) $("audio27").pause();
  }
  function render() {
    $("exit27").innerHTML = button("logout", profile ? "Odhlásit se" : "Ukončit režim hosta");
    dialog.querySelector("nav").innerHTML = Object.entries(tabs)
      .map(([k, v]) => button(k, v, k === tab))
      .join("");
    $("pane27").innerHTML = {
      plan,
      stats,
      find,
      read: reader,
      voice: listen,
      backup,
      exam: exams,
      quiz: testing,
      cloud: () =>
        server?.view("cloud", current()) || button("backup", "Zálohy"),
      team: () => server?.view("team", current()) || button("cloud", "Účet"),
    }[tab]();
    dialog.scrollTop = 0;
    clock();
  }
  function show(k) {
    if (dialog.open && k !== tab) stop();
    tab = k;
    notice("");
    render();
    if (!dialog.open) dialog.showModal();
    if (k === "find") $("query").focus();
  }
  dialog.addEventListener("close", () => {
    stop();
    if (audioURL) {
      URL.revokeObjectURL(audioURL);
      audioURL = null;
    }
    shelf();
  });
  function failure(e) {
    if (e.name !== "AbortError")
      notice(e.message || "Akci se nepodařilo dokončit.");
  }
  async function action(id) {
    let i = id.indexOf(":"),
      a = i < 0 ? id : id.slice(0, i),
      v = id.slice(i + 1);
    if (Object.hasOwn(tabs, a)) return show(a);
    if (a === "close") return dialog.close();
    if (a === "logout") return ctx.logout();
    if (a === "go") {
      dialog.close();
      ctx.go(target(topics.find((t) => t.key === v)));
      return;
    }
    if (a === "star") {
      extra.stars[v] = !extra.stars[v];
      save();
      let y = dialog.scrollTop;
      render();
      dialog.scrollTop = y;
      return;
    }
    if (a === "stars") {
      stars = !stars;
      return render();
    }
    if (a === "read") {
      selected = v;
      selection = "";
      return show("read");
    }
    if (a === "know") {
      ctx.hub.setStatus(selected, "umím");
      return setTimeout(() => show("plan"), 80);
    }
    if (a === "try") {
      selected = v;
      return test(current());
    }
    if (a === "answer") return answer(+v);
    if (a === "next") {
      quiz.i++;
      quiz.answered = false;
      return render();
    }
    if (a === "draw" || a === "here") {
      let kind = $("subject").value,
        t =
          a === "here"
            ? current()
            : take(
                topics.filter((t) => !kind || t.kind === kind),
                1,
              )[0];
      selected = t.key;
      extra.level = $("level").value;
      save();
      exam = {
        t,
        level: extra.level,
        prep: true,
        end: Date.now() + Math.min(60, Math.max(0, +$("prep").value)) * 60000,
        duration: Math.min(60, Math.max(1, +$("duration").value)),
        reply: "",
        feedback: "",
        dialog: "",
      };
      return render();
    }
    if (a === "reset") {
      stop();
      exam = null;
      return render();
    }
    if (a === "begin") return begin();
    if (a === "dictate") return dictate();
    if (["explain", "local", "follow", "grade"].includes(a)) return tutor(a);
    if (a === "speak") return api.read(spoken || exam.t.title, "cs-CZ");
    if (a === "stop") {
      stop();
      return notice("Zastaveno.");
    }
    if (a === "generate") return generate();
    if (a === "native") {
      stop();
      return window.speechSynthesis.speak(
        Object.assign(new SpeechSynthesisUtterance(text(current())), {
          lang: current().kind === "en" ? "en-GB" : "cs-CZ",
        }),
      );
    }
    if (a === "download") return download();
    if (a === "import") return $("file27").click();
    if (a === "cancel") {
      pending = null;
      return render();
    }
    if (a === "merge" || a === "replace") {
      if (confirm("Použít vybranou zálohu? Stránka se znovu načte.")) {
        if (pending.remote) server.accept(a);
        return restore(
          pending.data,
          a === "merge",
          pending.remote && a === "replace",
        );
      }
      return;
    }
    if (a === "report") {
      show("team");
      if ($("posttype")) $("posttype").value = "report";
      return;
    }
    if (a === "cloudop") return server.action(v, current());
  }
  document.addEventListener("click", async (e) => {
    let b = e.target.closest(".m27 [data-do],#shelf [data-do]");
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      await action(b.dataset.do);
    } catch (err) {
      failure(err);
    } finally {
      if (b.isConnected && !b.dataset.do.startsWith("answer:"))
        b.disabled = false;
    }
  });
  dialog.addEventListener("input", (e) => {
    let el = e.target;
    if (el.id === "query") {
      query = el.value;
      $("results").innerHTML = findList();
    }
    if (el.id === "reply" && exam) exam.reply = el.value;
  });
  dialog.addEventListener("change", async (e) => {
    let el = e.target;
    try {
      if (el.id === "group") {
        group = el.value;
        render();
      }
      if (el.id === "minutes" || el.dataset.day) {
        if (el.id === "minutes")
          extra.minutes = Math.min(360, Math.max(10, +el.value || 45));
        else extra.deadlines[el.dataset.day] = el.value;
        save();
        render();
      }
      if (el.id === "track") {
        stop();
        selected = el.value;
        render();
      }
      if (el.id === "file27" && el.files[0]) preview(await el.files[0].text());
    } catch (err) {
      failure(err);
    }
  });
  document.addEventListener("selectionchange", () => {
    let s = window.getSelection();
    if (s?.toString() && $("reading")?.contains(s.anchorNode))
      selection = s.toString().slice(0, 2000);
  });
  open.onclick = () => show(ctx.nav.page === "detail" ? "read" : "plan");
  for (let event of ["pointerdown", "keydown", "scroll", "input"])
    document.addEventListener(event, () => (lastActive = Date.now()), true);
  window.addEventListener(
    "keydown",
    (e) => {
      if (dialog.open) {
        if (ctx && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
          e.preventDefault();
          show("find");
        }
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  setInterval(clock, 1000);
  setInterval(() => {
    let now = Date.now(),
      dt = Math.floor((now - tick) / 1000);
    tick = now;
    if (!ctx || document.hidden || now - lastActive > 90000 || dt > 15) return;
    if (
      (dialog.open && !["cloud", "backup"].includes(tab)) ||
      (!dialog.open && ctx.nav.sec !== "menu")
    ) {
      extra.seconds[date()] = (extra.seconds[date()] || 0) + dt;
      save();
      shelf();
    }
  }, 10000);
  window.Study = {
    resumeSession,
    endSession,
    online,
    start,
    connect,
    searchEntries: entries,
    preview,
    download,
    loadVoice,
    show,
  };
})();
