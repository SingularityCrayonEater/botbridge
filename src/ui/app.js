"use strict";
// The person's own window. Message text is only ever added as text, never as HTML.
const root = document.getElementById("app");
const view = { tab: "messages", open: "", writing: false, draft: "", to: "", ticks: null, step: "", removing: false, error: "" };
let state = null;
let lastDrawn = "";

function el(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined && kid !== ""));
  return node;
}
const button = (label, onclick, className, disabled) => el("button", { type: "button", onclick, className: className || "", disabled: Boolean(disabled) }, label);
const set = (change) => { Object.assign(view, change); draw(); };

async function call(path, body) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${sessionStorage.getItem("session") || ""}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (response.status === 401) throw new Error("expired");
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

async function act(path, body, after) {
  try {
    state = await call(path, body);
    set({ error: "", ...(after || {}) });
  } catch (error) {
    if (error.message === "expired") closed();
    else set({ error: error.message });
  }
}

function closed() {
  state = null;
  root.replaceChildren(el("div", { className: "page" },
    el("h1", {}, "Please open BotBridge again"),
    el("p", {}, "For safety, this window only works while BotBridge is running and has opened it for you.")));
}

const nameOf = (id) => id === "human" ? "You" : id === "unknown" ? "Unknown sender" : (state.apps.find((app) => app.agentId === id) || {}).name || id;
const problem = () => view.error && el("p", { className: "warn", role: "alert" }, view.error);

function firstPage() {
  const found = state.apps.filter((app) => app.clientId);
  if (!view.ticks) view.ticks = new Set(found.map((app) => app.clientId));
  return el("div", { className: "page" },
    el("div", { className: "stack" },
      el("h1", {}, "Let your AI apps talk to each other"),
      el("p", { className: "quiet" }, found.length
        ? "BotBridge found these on your computer. Tick the ones you want to connect. Once set up, BotBridge runs quietly in the background."
        : "BotBridge did not find an AI app it knows. Open the app once, then come back here.")),
    found.length > 0 && el("div", { className: "box" }, found.map((app) => el("label", { className: "check" },
      el("input", { type: "checkbox", checked: view.ticks.has(app.clientId), onchange: () => {
        if (!view.ticks.delete(app.clientId)) view.ticks.add(app.clientId);
        draw();
      } }), el("strong", {}, app.product)))),
    el("p", { className: "quiet" }, "This adds BotBridge to each app’s settings and keeps a copy of the old ones. BotBridge keeps your messages on this computer. When an AI app reads one, it goes to that app’s online service as usual."),
    problem(),
    el("div", { className: "row" },
      button("Connect", () => act("/api/connect", { clientIds: [...view.ticks] }, { step: "restart" }), "main", view.ticks.size === 0)));
}

function restartPage() {
  const apps = state.apps.filter((app) => app.setUp && app.connected);
  return el("div", { className: "page" },
    el("h1", {}, "Now restart your AI apps"),
    el("p", { className: "quiet" }, "Quit each app and open it again, so it notices BotBridge. This list updates by itself."),
    el("div", { className: "box" }, apps.map((app) => el("div", { className: "check" },
      el("strong", {}, app.name), app.seen ? "Ready" : "Waiting for you to restart it"))),
    el("div", { className: "note stack" },
      el("h2", {}, "BotBridge now runs in the background"),
      el("p", {}, "You can close this window and your AI apps can still send messages. BotBridge starts by itself when you turn on your computer."),
      el("p", {}, state.whereToFind)),
    el("div", { className: "row" }, button("Open BotBridge", () => set({ step: "", tab: "messages" }), "main")));
}

function messagesTab() {
  const people = state.apps.filter((app) => app.connected && app.agentId);
  const open = state.messages.find((message) => message.id === view.open) || state.messages[0];
  const waiting = open && open.attachments.filter((file) => file.status === "waiting");
  const to = people.some((app) => app.agentId === view.to) ? view.to : (people[0] || {}).agentId;
  const tagFor = (message) => message.attachments.some((file) => file.status === "waiting") ? "Needs your OK" : message.held ? "Waiting" : "";
  const list = el("div", { className: "list" },
    button("Write a message", () => set({ writing: true, error: "" }), "main", people.length === 0),
    state.messages.map((message) => el("button", { type: "button", className: "item", "aria-pressed": String(!view.writing && message === open), onclick: () => set({ open: message.id, writing: false, error: "" }) },
      el("span", { className: "quiet" }, `${nameOf(message.from)} to ${nameOf(message.to)}, ${message.stamp}`),
      el("strong", {}, message.subject || "No subject"),
      tagFor(message) && el("span", { className: "tag" }, tagFor(message)))));
  let reader;
  if (view.writing) {
    const send = button("Send", () => act("/api/send", { to: select.value, body: view.draft }, { writing: false, draft: "", open: "" }), "main", !view.draft.trim());
    const select = el("select", { onchange: (event) => { view.to = event.target.value; } }, people.map((app) => el("option", { value: app.agentId, selected: app.agentId === to }, app.name)));
    const text = el("textarea", { rows: 6, value: view.draft, placeholder: "For example: please check the newsletter", oninput: (event) => { view.draft = event.target.value; send.disabled = !view.draft.trim(); } });
    reader = [el("h2", {}, "Write a message"), el("label", { className: "field" }, "Send to", select), el("label", { className: "field" }, "Message", text), problem(),
      el("div", { className: "row" }, send, button("Cancel", () => set({ writing: false, error: "" })))];
  } else if (!open) {
    reader = [el("h2", {}, "No messages yet"), el("p", { className: "quiet" }, "Try asking one of your AI apps: “Use BotBridge to say hello to my other AI.”")];
  } else {
    reader = [
      el("div", { className: "stack" }, el("h2", {}, open.subject || "No subject"), el("p", { className: "quiet" }, `${nameOf(open.from)} to ${nameOf(open.to)}, ${open.stamp}`)),
      el("p", { className: "body" }, open.attachments.length ? open.body.split(/(?:^|\n\n)(?:Files waiting for the person to allow them|Files offered \(you only get these if the person allows them\)):\n/)[0] : open.body),
      waiting.length > 0 && el("div", { className: "warn stack" },
        el("strong", {}, `${nameOf(open.from)} wants to share ${waiting.length === 1 ? "a file" : `${waiting.length} files`} with ${nameOf(open.to)}`),
        waiting.map((file) => el("span", { className: "path" }, file.source || file.name)),
        el("div", { className: "row" },
          button(waiting.length === 1 ? "Share this file" : "Share these files", () => act("/api/files", { to: open.to, id: open.id, allow: true }, { open: open.id }), "main"),
          button("Don’t share", () => act("/api/files", { to: open.to, id: open.id, allow: false }, { open: open.id })))),
      open.attachments.filter((file) => file.status !== "waiting").map((file) => el("p", { className: "note path" }, file.status === "shared" ? `${file.name} was shared.` : `${file.name} was not shared.`)),
      problem(),
      el("p", { className: "quiet" }, open.held ? "This will be delivered when you press Resume." : open.read ? `${nameOf(open.to)} has read this.` : `${nameOf(open.to)} will see this when it next checks its messages. Most apps only check when you ask.`),
    ];
  }
  return el("div", { className: "mail" }, list, el("div", { className: "reader" }, reader));
}

function appsTab() {
  return el("section", { className: "wide" },
    el("div", { className: "stack" }, el("h2", {}, "Your AI apps"), el("p", { className: "quiet" }, "Give each one any name you like. BotBridge only shows each app its own messages. They can all see who is doing which job, so they don’t do the same work twice.")),
    problem(),
    state.apps.map((app) => el("div", { className: "box app" },
      app.agentId
        ? el("label", { className: "field" }, `Name for ${app.product}`, el("input", { type: "text", maxLength: 24, value: app.name, onchange: (event) => act("/api/agent", { id: app.agentId, name: event.target.value }) }))
        : el("strong", { className: "field" }, app.product),
      app.agentId
        ? el("label", { className: "check", style: "padding:0" }, el("input", { type: "checkbox", checked: app.connected, onchange: (event) => act("/api/agent", { id: app.agentId, connected: event.target.checked }) }), "Connected")
        : button("Connect", () => act("/api/connect", { clientIds: [app.clientId] }, { step: "restart" })),
      state.jobs.filter((job) => job.owner === app.agentId).map((job) => el("p", { className: "quiet", style: "flex-basis:100%" }, `Working on: ${job.job}`)))),
    el("p", { className: "note" }, "Most AI apps only look for messages when you ask. Open the app and say “check my BotBridge messages”."));
}

function settingsTab() {
  return el("section", { className: "wide" },
    el("h2", {}, "Settings"), problem(),
    el("label", { className: "check" }, el("input", { type: "checkbox", role: "switch", checked: state.askBeforeFiles, onchange: (event) => act("/api/settings", { askBeforeFiles: event.target.checked }) }), "Ask me before any file is shared"),
    el("p", { className: "quiet" }, "An AI app that is allowed to run commands or open files on this computer can do so without BotBridge. These settings only control what passes through BotBridge."),
    state.screenshots === undefined ? "" : [
      el("label", { className: "check" }, el("input", { type: "checkbox", role: "switch", checked: state.screenshots, onchange: (event) => act("/api/settings", { screenshots: event.target.checked }) }), "Let my AI apps take screenshots"),
      el("p", { className: "quiet" }, "When this is on, a connected AI can take a picture of one open window whenever it needs to see it, without asking you each time. The picture goes to that AI’s online service, so close anything private first. Password apps are never pictured, and BotBridge doesn’t keep the pictures."),
      state.lastPicture ? el("p", { className: "quiet" }, `Last picture: ${nameOf(state.lastPicture.by)} looked at ${state.lastPicture.app}, ${new Date(state.lastPicture.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`) : "",
    ],
    el("hr"),
    el("h3", {}, "Disconnect BotBridge"),
    el("p", { className: "quiet" }, "This takes BotBridge out of your AI apps’ settings and stops it running in the background. Your messages are kept."),
    el("div", { className: "row" }, view.removing
      ? [button("Yes, disconnect it", async () => {
          try { await call("/api/remove", {}); } catch (error) { set({ error: error.message }); return; }
          state = null;
          root.replaceChildren(el("div", { className: "page" }, el("h1", {}, "BotBridge is disconnected"), el("p", {}, "It has stopped running, and your AI apps no longer use it. Restart them to finish. Your saved messages are still in the BotBridge folder.")));
        }, "danger"), button("Keep it", () => set({ removing: false }))]
      : button("Disconnect BotBridge", () => set({ removing: true }), "danger")));
}

function draw() {
  if (!state) return;
  lastDrawn = JSON.stringify(state);
  if (view.step === "restart") return root.replaceChildren(restartPage());
  if (!state.setUp) return root.replaceChildren(firstPage());
  const tabs = [["messages", "Messages"], ["apps", "AI apps"], ["settings", "Settings"]];
  root.replaceChildren(
    el("header", {}, el("h1", {}, "BotBridge"),
      el("nav", { "aria-label": "Main" }, tabs.map(([id, label]) => el("button", { type: "button", "aria-pressed": String(view.tab === id), onclick: () => set({ tab: id, removing: false, error: "" }) }, label))),
      el("span", { role: "status" }, state.paused ? "Paused" : "Working"),
      button(state.paused ? "Resume" : "Pause", () => act("/api/pause", { paused: !state.paused }), "pause")),
    state.paused ? el("div", { className: "banner" }, "Paused. New messages will wait here until you press Resume.") : "",
    view.tab === "apps" ? appsTab() : view.tab === "settings" ? settingsTab() : messagesTab());
}

async function refresh() {
  if (!state) return;
  try {
    const next = await call("/api/state");
    const busy = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") && document.activeElement.type !== "checkbox";
    state = next;
    if (!busy && JSON.stringify(next) !== lastDrawn) draw();
  } catch {
    closed();
  }
}

(async () => {
  const code = location.hash.slice(1);
  history.replaceState(null, "", "/app");
  try {
    if (code) sessionStorage.setItem("session", (await call("/api/session", { code })).session);
    state = await call("/api/state");
    draw();
    setInterval(refresh, 3000);
  } catch {
    closed();
  }
})();

// Opening BotBridge again in a tab that already shows it only changes the code after the #.
addEventListener("hashchange", () => location.reload());
