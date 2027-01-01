window.M27cloud = ({
  profile,
  snapshot,
  preview,
  restore,
  validate,
  score,
  notice,
  refresh,
  lessons,
  topics,
  esc,
  row,
  button,
  note,
  entry = false,
}) => {
  const url = "https://stxdjqygywhkreufzuhl.supabase.co",
    key = "sb_publishable_cpjpBpxBGHNYFczALwdJAQ_h3wUsOhb";
  const $ = (id) => document.getElementById(id),
    op = (s, l, p = false) => button("cloudop:" + s, l, p);
  const storageKey = entry
    ? "m27-login-temp"
    : "m27-session:" + (profile || "__host__");
  const db = window.supabase.createClient(url, key, {
    auth: { storage: sessionStorage, storageKey, detectSessionInUrl: false },
  });
  let user,
    me,
    members = [],
    posts = [],
    matches = [],
    scores = [],
    duel,
    rev = 0,
    base = "",
    active = true,
    syncing = null,
    conflict = null,
    linked = false,
    state = "Místní režim",
    timer,
    invites = [],
    working = false;
  const admin = () => me?.access_level === "admin",
    approved = () => admin() || me?.access_level === "active";
  const send = async (q) => {
    let { data, error } = await q;
    if (error)
      throw Error(
        error.code === "23505"
          ? "Záznam již existuje. Zkontroluj přezdívku nebo obnov data."
          : error.message,
      );
    return data;
  };
  const marker = () => storageKey + ":" + user.id;
  const fingerprint = async (data) => {
    let json = JSON.stringify(data, (k, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
    );
    return Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json)),
      ),
    ).join("-");
  };
  function status(x) {
    state = x;
    if ($("sync27")) $("sync27").textContent = x;
    if ($("syncHome")) $("syncHome").textContent = x;
  }
  function mark(r, h) {
    rev = r;
    base = h;
    linked = true;
    conflict = null;
    localStorage.setItem(marker(), JSON.stringify({ rev, base }));
    status("Synchronizováno · verze " + rev);
  }
  function sync(manual = false) {
    if (syncing) return syncing;
    syncing = runSync(manual).finally(() => { syncing = null; });
    return syncing;
  }
  async function runSync(manual) {
    if (
      !active ||
      !user ||
      (!linked && !manual) ||
      (conflict && !manual)
    )
      return;
    const id = user.id,
      p = snapshot(),
      hash = await fingerprint(p.data),
      remote = await send(
        db.from("study_progress").select("rev").eq("uid", id).maybeSingle(),
      );
    if (!active || user?.id !== id) return;
    if (remote && (!linked || remote.rev !== rev)) {
      let full = await send(
        db.from("study_progress").select("*").eq("uid", id).single(),
      );
      if (!active || user?.id !== id) return;
      let valid = validate(JSON.stringify(full.payload)),
        h = await fingerprint(valid);
      if (h === hash) return mark(full.rev, h);
      conflict = { ...full, hash: h };
      status("Na jiném zařízení je další verze. Otevři Účet pro porovnání.");
      if (manual) preview(JSON.stringify(full.payload), true);
      else if ($("cloudState")) refresh();
      return;
    }
    if (!remote || hash !== base) {
      const values = { payload: p, rev: (remote?.rev || 0) + 1 };
      let res = await send(
        (remote
          ? db
              .from("study_progress")
              .update(values)
              .eq("uid", id)
              .eq("rev", rev)
          : db.from("study_progress").insert(values)
        )
          .select("rev")
          .maybeSingle(),
      );
      if (!res) throw Error("Změna na jiném zařízení. Zkus porovnání znovu.");
      if (active && user?.id === id) mark(res.rev, hash);
    } else status("Synchronizováno · verze " + rev);
  }
  async function bounded(operation) {
    let handle;
    try {
      return await Promise.race([
        operation,
        new Promise((_, reject) => {
          handle = setTimeout(() => reject(Error("Čas vypršel")), 5000);
        }),
      ]);
    } finally {
      clearTimeout(handle);
    }
  }
  async function signOut() {
    if (linked || syncing) {
      try {
        await bounded((async () => {
          if (syncing) await syncing;
          await sync();
          if (conflict) throw Error("Odlišné verze");
        })());
      } catch {
        if (!confirm("Poslední změny možná zůstaly pouze na tomto zařízení. Opravdu se chceš odhlásit?"))
          return false;
      }
    }
    active = false;
    clearInterval(timer);
    if (user || sessionStorage.getItem(storageKey)) {
      try {
        await bounded(send(db.auth.signOut({ scope: "local" })));
      } catch {
        alert("Odhlášení na serveru se nepodařilo potvrdit. Přihlášení v této kartě se ukončí.");
      }
    }
    return true;
  }
  function accept(mode) {
    if (!conflict) throw Error("Otevři znovu účet a porovnej verze.");
    mark(conflict.rev, conflict.hash);
    if (mode === "merge")
      localStorage.setItem(marker(), JSON.stringify({ rev, base: "" }));
  }
  async function loadTeam() {
    members = await send(
      db
        .from("class_members")
        .select("*")
        .order("progress", { ascending: false, nullsFirst: false })
        .order("tests", { ascending: false, nullsFirst: false }),
    );
    me = members.find((x) => x.uid === user.id);
    if (!approved()) {
      posts = [];
      matches = [];
      scores = [];
      lessons([]);
      return;
    }
    [posts, matches, scores, invites] = await Promise.all([
      send(
        db
          .from("class_posts")
          .select("*")
          .order("created", { ascending: false }),
      ),
      send(
        db
          .from("class_matches")
          .select("*")
          .order("created", { ascending: false }),
      ),
      send(db.from("class_scores").select("*")),
      admin()
        ? send(
            db
              .from("class_invites")
              .select("*")
              .gt("created", new Date(Date.now() - 86400000).toISOString()),
          )
        : [],
    ]);
    if (active) lessons(posts);
  }
  async function init() {
    const session = await send(db.auth.getSession());
    if (!active || !session.session) return;
    user = session.session.user;
    let m = JSON.parse(localStorage.getItem(marker()) || "null");
    if (m) {
      rev = m.rev;
      base = m.base;
      linked = true;
      status("Kontroluji verzi…");
    } else status("Přihlášeno · synchronizace je vypnutá");
    await loadTeam();
    if (active) {
      await sync();
      refresh();
      if (sessionStorage.getItem("m27-welcome")) {
        sessionStorage.removeItem("m27-welcome");
        window.Study.show("cloud");
      }
    }
  }
  const error = (e) => {
    if (active) status("Synchronizace čeká · " + e.message);
  };
  if (profile && !entry) {
    init().catch(error);
    timer = setInterval(() => {
      if (!document.hidden) sync().catch(error);
    }, 20000);
  }
  const nick = (id) =>
    esc(members.find((m) => m.uid === id)?.nickname || "Student");
  const title = (k) => esc(topics.find((t) => t.key === k)?.title || k);
  const names = {
    board: "Nástěnka",
    lesson: "Učivo",
    note: "Poznámka",
    report: "Hlášení",
  };
  function view(tab, t) {
    if (!profile)
      return (
        "<h3>Studuješ jako host</h3><p>Pro oddělení dat nejdřív přejdi přes odhlášení na místní profil. Pro každého studenta vytvoř samostatnou přezdívku. Přenos dat je dostupný i bez přihlášení.</p>" +
        button("backup", "Zálohy")
      );
    if (!user)
      return (
        "<h3>Online účet</h3><p>" +
        (entry
          ? "Pro studium na více zařízeních použij vždy stejné přihlášení."
          : "Propojíš svůj místní profil s online účtem.") +
        ' Použij heslo k maturitnímu webu. Databázové heslo sem nepatří.</p><label>Přihlašovací jméno nebo e-mail správce<input id="login27" autocomplete="username"></label><label>Heslo k webu<input type="password" id="pass27" autocomplete="current-password"></label>' +
        row(
          op("login", "Přihlásit online", true),
          entry ? "" : button("backup", "Zálohy"),
        ) +
        '<article><h3>První přihlášení</h3><p>Spolužáci použijí jméno bez diakritiky (3 až 30 znaků), vlastní heslo alespoň 12 znaků a jednorázovou pozvánku od správce. Pozvánka se spotřebuje při registraci.</p><label>Pozvánka<input id="invite27" autocomplete="off"></label>' +
        op("signup", "Vytvořit účet z pozvánky") +
        "<details><summary>Registrace správce</summary><p>Vyžaduje ověření e-mailu vlastníka projektu. Po potvrzení v e-mailu se vrať sem a přihlas se.</p>" +
        op("owner", "Odeslat ověření e-mailu") +
        "</details></article>"
      );
    if (tab === "cloud")
      return (
        '<h3 id="cloudState">' +
        esc(user.email.replace("@students.maturita.invalid", "")) +
        '</h3><p id="sync27">' +
        esc(state) +
        "</p><p>Synchronizace ukládá obsah studijní zálohy do tvého soukromého účtu. Při rozdílných verzích se rozhodneš, zda je sloučit, nebo načíst data z cloudu. Přihlášení platí v této kartě.</p>" +
        row(
          op(
            "sync",
            conflict
              ? "Porovnat verze"
              : linked
                ? "Synchronizovat teď"
                : "Zapnout synchronizaci",
            true,
          ),
          button("backup", "Zálohy"),
          button("team", "Třída"),
        ) +
        (linked ? op("unlink", "Vypnout synchronizaci") : "")
      );
    if (!me)
      return (
        '<h3>Vstup do 4.D</h3><p>Přezdívku uvidí spolužáci. O přijetí rozhodne správce.</p><label>Přezdívka<input id="nickname" maxlength="32" value="' +
        esc(profile.startsWith("online:") ? "" : profile) +
        '"></label>' +
        op("join", "Požádat o vstup", true)
      );
    if (!approved())
      return (
        "<p>" +
        (me.access_level === "blocked"
          ? "Přístup je pozastaven."
          : "Čekáš na schválení správcem.") +
        "</p>" +
        op("refresh", "Zkontrolovat")
      );
    if (duel) {
      let q = duel.questions[duel.pos];
      return (
        "<h3>Souboj · " +
        (duel.pos + 1) +
        " / 5</h3><p>" +
        esc(q.term) +
        "</p>" +
        q.choices.map((x, i) => op("ans/" + i, x)).join("") +
        op("quit", "Zpět")
      );
    }
    let people = members.filter((m) =>
      ["active", "admin"].includes(m.access_level),
    );
    return (
      row(
        "<h3>4.D · " + nick(user.id) + "</h3>",
        op("refresh", "Obnovit"),
        button("cloud", "Účet"),
      ) +
      (admin()
        ? "<article><h3>Správa třídy</h3>" +
          op("invite", "Vygenerovat pozvánku na 24 hodin") +
          invites
            .map((x) =>
              row(
                "<code>" + esc(x.token) + "</code>",
                op("revoke/" + x.token, "Zrušit"),
              ),
            )
            .join("") +
          members
            .filter((m) => m.uid !== user.id)
            .map((m) =>
              row(
                nick(m.uid),
                m.access_level !== "active"
                  ? op("allow/" + m.uid, "Schválit")
                  : op("block/" + m.uid, "Pozastavit"),
              ),
            )
            .join("") +
          "</article>"
        : "") +
      "<article><h3>Třídní žebříček</h3><p>Podíl zvládnutých témat a průměr nejlepších testů. Výsledky sdílíš dobrovolně.</p>" +
      people
        .filter((m) => m.progress != null)
        .map((m, i) =>
          row(
            "<b>" + (i + 1) + ". " + nick(m.uid) + "</b>",
            m.progress + " % · testy " + m.tests + " %",
          ),
        )
        .join("") +
      row(
        op("share", "Sdílet aktuální výsledky"),
        op("hide", "Skrýt výsledky"),
      ) +
      "</article>" +
      '<article><h3>Souboje 1 na 1</h3><p>Stejných pět otázek pro oba hráče. Výsledky jsou tréninkové.</p><select id="opponent" aria-label="Soupeř">' +
      people
        .filter((m) => m.uid !== user.id)
        .map(
          (m) => '<option value="' + m.uid + '">' + nick(m.uid) + "</option>",
        )
        .join("") +
      "</select>" +
      op("duel", "Vyzvat v tématu " + t.title) +
      matches
        .map((m) => {
          let sc = (id) =>
            scores.find((s) => s.match_id === m.id && s.player === id)?.score ??
            "–";
          return row(
            title(m.topic) +
              " · " +
              nick(m.host) +
              " " +
              sc(m.host) +
              " : " +
              sc(m.guest) +
              " " +
              nick(m.guest),
            sc(user.id) === "–" ? op("play/" + m.id, "Hrát") : "",
          );
        })
        .join("") +
      "</article>" +
      "<article><h3>" +
      title(t.key) +
      '</h3><p>Jiné téma vybereš přes Hledat → Soustředění. Hlášení vidíš ty a správce, ostatní příspěvky celá třída.</p><select id="posttype" aria-label="Typ příspěvku">' +
      Object.entries(names)
        .filter(([k]) => k !== "lesson" || admin())
        .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
        .join("") +
      '</select><textarea id="postbody" placeholder="Napiš příspěvek…" maxlength="15000"></textarea>' +
      row(op("copy", "Vložit vlastní poznámku"), op("post", "Odeslat", true)) +
      "</article>" +
      posts
        .map(
          (p) =>
            "<article><h4>" +
            names[p.kind] +
            " · " +
            nick(p.author) +
            "</h4><b>" +
            title(p.topic) +
            "</b><p>" +
            esc(p.body) +
            "</p>" +
            row(
              button("read:" + p.topic, "Studovat"),
              ...(p.author === user.id || admin()
                ? [
                    op("edit/" + p.id, "Upravit"),
                    op("delete/" + p.id, "Smazat"),
                  ]
                : []),
            ) +
            "</article>",
        )
        .join("")
    );
  }

  function game(m) {
    let t = topics.find((x) => x.key === m.topic),
      seed = parseInt(m.id.slice(0, 8), 16);
    function pick(a, n) {
      let b = [...a],
        out = [];
      while (b.length && out.length < n) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        out.push(b.splice(seed % b.length, 1)[0]);
      }
      return out;
    }
    const pool = topics
      .filter((x) => x.kind === t.kind)
      .flatMap((x) => x.terms);
    let questions = pick(t.terms.length >= 5 ? t.terms : pool, 5).map((x) => ({
      ...x,
      choices: pick(
        [
          x.def,
          ...pick(
            [
              ...new Set(
                pool.map((y) => y.def).filter((z) => z && z !== x.def),
              ),
            ],
            3,
          ),
        ],
        4,
      ),
    }));
    return { id: m.id, questions, pos: 0, total: 0 };
  }
  async function action(v, t) {
    if (working) return;
    working = true;
    try {
      let [a, id] = v.split("/");
      if (["login", "signup", "owner"].includes(a)) {
        let login = $("login27").value.trim().toLowerCase(),
          password = $("pass27").value,
          email = login.includes("@")
            ? login
            : login + "@students.maturita.invalid";
        if (!login || !password) throw Error("Vyplň přihlášení.");
        if (a !== "login" && (password.length < 12 || password.length > 72))
          throw Error("Zvol heslo o 12 až 72 znacích.");
        if (a === "owner") {
          if (!login.includes("@")) throw Error("Zadej e-mail správce.");
          await send(
            db.auth.signUp({
              email,
              password,
              options: {
                emailRedirectTo: "https://stepan12ck.github.io/Maturita-2027/",
              },
            }),
          );
          $("pass27").value = "";
          notice("Zkontroluj e-mail. Po ověření se přihlas.");
          return;
        }
        if (a === "signup") {
          if (!/^[a-z0-9._-]{3,30}$/.test(login))
            throw Error("Použij 3 až 30 znaků bez diakritiky.");
          const r = await fetch(url + "/functions/v1/join-class", {
            method: "POST",
            headers: { apikey: key, "Content-Type": "application/json" },
            body: JSON.stringify({
              login,
              password,
              token: $("invite27").value.trim(),
            }),
          });
          if (!r.ok)
            throw Error(
              r.status === 409
                ? "Jméno nelze použít. Požádej o novou pozvánku."
                : "Zkontroluj pozvánku a délku hesla.",
            );
        }
        const auth = await send(
          db.auth.signInWithPassword({ email, password }),
        );
        if (entry) {
          const name = "online:" + auth.user.id;
          sessionStorage.setItem(
            "m27-session:" + name,
            JSON.stringify(auth.session),
          );
          sessionStorage.setItem("m27-online", name);
          sessionStorage.removeItem(storageKey);
          sessionStorage.setItem("m27-welcome", "1");
          location.reload();
          return;
        }
        await init();
        return;
      }
      if (a === "unlink") {
        localStorage.removeItem(marker());
        linked = false;
        conflict = null;
        rev = 0;
        base = "";
        status("Synchronizace vypnutá");
        refresh();
        return;
      }
      if (a === "sync") {
        await sync(true);
        if (!conflict) refresh();
        return;
      }
      if (a === "join")
        await send(
          db
            .from("class_members")
            .insert({ nickname: $("nickname").value.trim() }),
        );
      if (a === "invite") await send(db.from("class_invites").insert({}));
      if (a === "revoke")
        await send(db.from("class_invites").delete().eq("token", id));
      if (a === "allow" || a === "block")
        await send(
          db
            .from("class_members")
            .update({ access_level: a === "allow" ? "active" : "blocked" })
            .eq("uid", id),
        );
      if (a === "share" || a === "hide") {
        let s = score();
        await send(
          db
            .from("class_members")
            .update({
              progress: a === "share" ? s.total : null,
              tests: a === "share" ? s.quiz : null,
            })
            .eq("uid", user.id),
        );
      }
      if (a === "post") {
        let body = $("postbody").value.trim();
        if (!body) throw Error("Příspěvek je prázdný.");
        await send(
          db
            .from("class_posts")
            .insert({ kind: $("posttype").value, topic: t.key, body }),
        );
      }
      if (a === "copy") {
        $("posttype").value = "note";
        $("postbody").value = note(t);
        if (!note(t)) notice("K tématu zatím nemáš poznámku.");
        return;
      }
      if (a === "edit") {
        let body = prompt("Upravit obsah", posts.find((p) => p.id === id).body);
        if (!body?.trim()) return;
        await send(db.from("class_posts").update({ body }).eq("id", id));
      }
      if (a === "delete" && confirm("Smazat tento příspěvek?"))
        await send(db.from("class_posts").delete().eq("id", id));
      if (a === "duel") {
        let guest = $("opponent").value;
        if (!guest) throw Error("Ve třídě zatím nemáš protihráče.");
        await send(db.from("class_matches").insert({ guest, topic: t.key }));
      }
      if (a === "play") {
        duel = game(matches.find((m) => m.id === id));
        refresh();
        return;
      }
      if (a === "quit") duel = null;
      if (a === "ans") {
        let q = duel.questions[duel.pos],
          total = duel.total + Number(q.choices[+id] === q.def);
        if (duel.pos < 4) {
          duel.total = total;
          duel.pos++;
          refresh();
          return;
        }
        await send(
          db.from("class_scores").insert({ match_id: duel.id, score: total }),
        );
        duel = null;
      }
      await loadTeam();
      refresh();
    } finally {
      working = false;
    }
  }
  return {
    action,
    signOut,
    view,
    accept,
    changed() {},
    disconnect() {
      active = false;
      clearInterval(timer);
      db.auth.stopAutoRefresh();
    },
    get status() {
      return state;
    },
  };
};
