// streamPhoneDeck desktop host — Electron shell (menu-bar/tray app).
//
// This is a thin wrapper around the headless host core in src/host.mjs: it starts
// the TLS server, lives in the menu bar / system tray, and opens a window that
// renders the pairing QR. All the security lives in the core; this file is UI.
//
// Dev:    npm start                 (opens the tray + pairing window)
//         DECK_DRY_RUN=1 npm start  (log actions instead of running them)
//         SMOKE=1 npm start         (boot the core, print SMOKE OK, exit — no UI)

import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, dialog, shell, safeStorage } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import qrcode from "qrcode";
import { createHost, webhookRoutes, agentRoutes } from "./src/host.mjs";
import { createLocalServer } from "./src/local.mjs";
import { createEditorRoutes } from "./src/panel/editorRoutes.mjs";
import { createEdges } from "./src/edges/electron.mjs";
import { createEdgeControls } from "./src/edges/controls.mjs";
import { execute, frontmostApp } from "./src/executor.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SMOKE = !!process.env.SMOKE;
const dryRun = ["1", "true", "yes"].includes((process.env.DECK_DRY_RUN ?? "").toLowerCase());

app.setName("streamPhoneDeck"); // internal name: keeps existing users' settings folder. Shown name is DeskAssist.

// Test/dev overrides, so a second copy can run beside an installed one:
//   DECK_USER_DATA  separate data dir (also a separate single-instance lock)
//   DECK_PORT / DECK_LOCAL_PORT  other ports than 8788 / 8789
if (process.env.DECK_USER_DATA) app.setPath("userData", process.env.DECK_USER_DATA);
const HOST_PORT = process.env.DECK_PORT ? Number(process.env.DECK_PORT) : undefined;
const LOCAL_PORT = process.env.DECK_LOCAL_PORT ? Number(process.env.DECK_LOCAL_PORT) : 8789;

// Only one host may bind the port; a second launch re-opens a window in the
// running one: the editor with `--editor`, otherwise the pair window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => (argv.includes("--editor") ? createEditorWindow() : createPairWindow()));
}

let host;
let tray;
let pairWindow;
let appsWindow;
let editorWindow;
let edges;

function createPairWindow() {
  if (pairWindow && !pairWindow.isDestroyed()) {
    pairWindow.show();
    pairWindow.focus();
    return;
  }
  pairWindow = new BrowserWindow({
    width: 420,
    height: 680,
    resizable: false,
    fullscreenable: false,
    title: "DeskAssist — Pair a phone",
    ...deskWindowLook(),
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  pairWindow.loadFile(join(__dirname, "pair.html"));
  pairWindow.on("closed", () => {
    pairWindow = null;
  });
}

// The layout editor in its own app window (not a browser tab): native title
// bar area, a Dock / taskbar icon while it's open, and a native "discard
// changes?" prompt. It's the same page the host serves on loopback, so the
// live preview stays the real panel.
const EDITOR_CHROME_CSS = {
  // macOS: the traffic lights sit in the header; the header drags the window.
  darwin: "header{padding-left:84px!important;-webkit-app-region:drag;min-height:52px}header button,header select,header input{-webkit-app-region:no-drag}",
  // Windows: native min/max/close drawn over the header's right end.
  win32: "header{padding-right:150px!important;-webkit-app-region:drag;min-height:44px}header button,header select,header input{-webkit-app-region:no-drag}",
};

function createEditorWindow() {
  if (editorWindow && !editorWindow.isDestroyed()) {
    editorWindow.show();
    editorWindow.focus();
    return;
  }
  const mac = process.platform === "darwin";
  const win = process.platform === "win32";
  editorWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 620,
    title: "DeskAssist — Panel layout",
    backgroundColor: "#0b0b0e",
    show: false,
    ...(mac ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 18, y: 18 } } : {}),
    ...(win ? { titleBarStyle: "hidden", titleBarOverlay: { color: "#0e0e11", symbolColor: "#f2f2f3", height: 44 } } : {}),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const origin = `http://127.0.0.1:${LOCAL_PORT}`;
  const wc = editorWindow.webContents;
  // Stay on the editor: anything else opens in the browser, never in this window.
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    if (!url.startsWith(`${origin}/editor/`)) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  wc.on("dom-ready", () => {
    const css = EDITOR_CHROME_CSS[process.platform];
    if (css) wc.insertCSS(css).catch(() => {});
  });
  // The editor asks before leaving with unsaved changes; show that natively.
  wc.on("will-prevent-unload", (e) => {
    const choice = dialog.showMessageBoxSync(editorWindow, {
      type: "question",
      buttons: ["Keep editing", "Discard changes"],
      defaultId: 0,
      cancelId: 0,
      message: "You have unsaved changes to the panel layout.",
      detail: "Discard them and close the editor?",
    });
    if (choice === 1) e.preventDefault(); // allow the close
  });
  editorWindow.once("ready-to-show", () => editorWindow.show());
  // The local server may still be starting (e.g. opened with --editor at launch):
  // retry the load for a few seconds instead of leaving a blank window.
  let tries = 0;
  wc.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (!isMain || code === -3 /* aborted */ || tries >= 20 || !editorWindow || editorWindow.isDestroyed()) return;
    tries++;
    setTimeout(() => editorWindow?.loadURL(`${origin}/editor/`).catch(() => {}), 400);
  });
  editorWindow.loadURL(`${origin}/editor/`).catch(() => {});
  if (mac) app.dock?.show?.();
  editorWindow.on("closed", () => {
    editorWindow = null;
    if (mac) app.dock?.hide?.(); // back to a menu-bar utility
  });
}

// The Desk look's window material: native glass where the OS has it.
function deskWindowLook() {
  if (process.platform === "darwin") return { vibrancy: "under-window", visualEffectState: "active", backgroundColor: "#00000000" };
  if (process.platform === "win32") return { backgroundMaterial: "acrylic", backgroundColor: "#111114" };
  return { backgroundColor: "#111114" };
}

function createAppsWindow() {
  if (appsWindow && !appsWindow.isDestroyed()) {
    appsWindow.show();
    appsWindow.focus();
    return;
  }
  appsWindow = new BrowserWindow({
    width: 440,
    height: 640,
    resizable: false,
    fullscreenable: false,
    title: "DeskAssist — Allowed apps",
    ...deskWindowLook(),
    webPreferences: { preload: join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true },
  });
  appsWindow.loadFile(join(__dirname, "apps.html"));
  appsWindow.on("closed", () => {
    appsWindow = null;
  });
}

// Scan common macOS locations for launchable .app bundles.
function listInstalledApps() {
  if (process.platform !== "darwin") return [];
  const dirs = [
    "/Applications",
    "/System/Applications",
    "/System/Applications/Utilities",
    join(app.getPath("home"), "Applications"),
  ];
  const names = new Set();
  for (const d of dirs) {
    try {
      for (const entry of readdirSync(d)) {
        if (entry.endsWith(".app")) names.add(entry.slice(0, -4));
      }
    } catch {
      // directory may not exist — skip
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function buildTrayMenu() {
  const devices = host.listDevices();
  const deviceItems = devices.length
    ? devices.map((d) => ({
        label: `Unpair "${d.name}" (${d.deviceId.slice(0, 6)}…)`,
        click: () => {
          host.revoke(d.deviceId);
          refresh();
        },
      }))
    : [{ label: "No paired devices", enabled: false }];

  return Menu.buildFromTemplate([
    { label: `Host: ${host.name} · port ${host.port}`, enabled: false },
    { type: "separator" },
    { label: "Pair a phone…", click: createPairWindow },
    { label: "Edit panel layout…", click: createEditorWindow },
    { label: "Edit layout in browser", click: () => shell.openExternal(`http://127.0.0.1:${LOCAL_PORT}/editor/`) },
    { label: "Recalibrate desk edges", click: () => edges?.recalibrate() },
    { label: "Open panel in browser", click: () => shell.openExternal(`http://127.0.0.1:${LOCAL_PORT}/panel/?device=monitor`) },
    { label: "Paired devices", submenu: deviceItems },
    { label: "Allowed apps…", click: createAppsWindow },
    { type: "separator" },
    {
      label: "Allow shell commands (⚠️ runs code)",
      type: "checkbox",
      checked: host.getAllowShell(),
      click: (item) => {
        if (item.checked) {
          // Enabling the RCE path — confirm first. Deny reverts the checkbox.
          const choice = dialog.showMessageBoxSync({
            type: "warning",
            buttons: ["Cancel", "Allow shell commands"],
            defaultId: 0,
            cancelId: 0,
            title: "Allow shell commands?",
            message: "Shell tiles run arbitrary commands on this Mac.",
            detail:
              "Any paired phone will be able to execute shell commands here. Only enable this if you trust every paired device. You can turn it off again anytime.",
          });
          if (choice !== 1) {
            host.setAllowShell(false);
            refresh();
            return;
          }
        }
        host.setAllowShell(item.checked);
        refresh();
      },
    },
    {
      label: "Open at login",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { label: "Quit DeskAssist", click: () => app.quit() },
  ]);
}

function refresh() {
  if (tray) tray.setContextMenu(buildTrayMenu());
  if (pairWindow && !pairWindow.isDestroyed()) pairWindow.webContents.send("devices:changed");
}

// Standard app menu, so ⌘C / ⌘V / ⌘Z / ⌘W (Ctrl on Windows) work in the editor's fields.
function setAppMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      { role: "editMenu" },
      { role: "viewMenu", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
      { role: "windowMenu" },
    ]),
  );
}

// Clicking the Dock icon brings the editor back to the front.
app.on("activate", () => {
  if (editorWindow && !editorWindow.isDestroyed()) editorWindow.show();
});

app.whenReady().then(async () => {
  setAppMenu();
  app.dock?.hide?.(); // menu-bar utility, no dock icon

  const dir = join(app.getPath("userData"), "data");
  // Integration secrets are encrypted with the OS keychain via safeStorage.
  host = createHost({ dir, dryRun, port: HOST_PORT, localPort: LOCAL_PORT, secretCrypto: safeStorage });
  host.server.on("error", (err) => {
    const msg =
      err.code === "EADDRINUSE"
        ? `Port ${host.port} is already in use. Is another copy of DeskAssist running?`
        : `Could not start the host: ${err.message}`;
    dialog.showErrorBox("DeskAssist", msg);
    app.quit();
  });
  await host.listen();
  console.log(`host listening on :${host.port} (${host.name})`);

  // Loopback-only browser panel + (later) layout editor. A failure here must not
  // take down pairing, so it only logs.
  const local = createLocalServer({
    port: LOCAL_PORT,
    panelApi: host.panelApi,
    routes: { ...createEditorRoutes({ store: host.panelStore, listDevices: host.listDevices, secrets: host.secrets, providers: host.providers, rules: host.rules, runner: host.runner }), ...webhookRoutes(host), ...agentRoutes(host) },
  });
  await local.listen().then(
    () => console.log(`browser panel on http://127.0.0.1:${LOCAL_PORT}/panel/`),
    (err) => console.warn(`browser panel unavailable: ${err.message}`),
  );

  // Desk edges (Stage 16): overlay windows at the screen edges, on when the editor turns them on.
  const store = host.panelStore;
  edges = createEdges({
    getSettings: () => store.config().settings,
    saveEdges: (floating) => {
      const cfg = store.config();
      store.save({ ...cfg, settings: { ...cfg.settings, edges: { ...cfg.settings.edges, floating } } });
    },
    controls: createEdgeControls({ execute: (a) => execute(a, { dryRun }), media: host.providers.media, audio: host.control.providers.audio, system: host.control.providers.winsys }),
    frontmostApp,
  });
  await edges.start();
  let edgesRev = store.rev;
  setInterval(() => {
    if (store.rev !== edgesRev) {
      edgesRev = store.rev;
      edges.reload();
    }
  }, 1500).unref?.();
  if (process.env.EDGES_SMOKE) {
    // Development check: show the overlay with edges on, capture it, and quit.
    const { runEdgesSmoke } = await import("./scripts/edges-smoke.mjs");
    await runEdgesSmoke({ edges, store });
    app.quit();
    return;
  }

  if (SMOKE) {
    console.log("SMOKE OK");
    setTimeout(() => app.quit(), 100);
    return;
  }

  // Tray icon (a black+alpha template image; macOS recolors it for the menu bar).
  const icon = nativeImage.createFromPath(join(__dirname, "assets", "trayTemplate.png"));
  if (process.platform === "darwin" && !icon.isEmpty()) icon.setTemplateImage(true);
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip("DeskAssist");
  tray.setContextMenu(buildTrayMenu());
  if (process.argv.includes("--editor")) createEditorWindow();

  ipcMain.handle("pairing:start", async () => {
    const { payload, expiresAt } = host.startPairing();
    const qr = await qrcode.toDataURL(JSON.stringify(payload), { margin: 1, width: 320 });
    refresh();
    return { ...payload, expiresAt, qr };
  });
  ipcMain.handle("devices:list", () => host.listDevices());
  ipcMain.handle("devices:revoke", (_e, id) => {
    host.revoke(id);
    refresh();
    return host.listDevices();
  });

  ipcMain.handle("shortcut:record", (_e, combo) => host.setRecordedCombo(combo));
  ipcMain.handle("apps:installed", () => listInstalledApps());
  ipcMain.handle("apps:allowed", () => host.listAllowedApps());
  ipcMain.handle("apps:set", (_e, name, on) => host.setAppAllowed(name, on));

  createPairWindow();
});

// Menu-bar app: keep running after the pairing window is closed. Quit only from
// the tray menu. (Subscribing to this event overrides the default auto-quit.)
app.on("window-all-closed", () => {});
