import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { CameraView, useCameraPermissions } from "expo-camera";

import { addPairing, loadPairings, removePairing, setActivePairing, type Pairing, type PairingsState } from "./src/storage";
import { resultFeedback, selectFeedback, tapFeedback } from "./src/haptics";
// Everything host-facing goes through host.ts, which routes to the encrypted
// transport or the demo simulation — so no call site below knows the difference.
import { apps as fetchApps, foreground, hello, pair, sendAction, status as fetchStatus } from "./src/host";
import { demoPairing, isDemo } from "./src/demo";
import type { HostStatus } from "./src/rpc";
import { HostsSheet } from "./src/HostsSheet";
import { VolumeSheet } from "./src/VolumeSheet";
import { ImportProfileSheet } from "./src/ImportProfileSheet";
import { loadCols, loadHomeView, loadProfiles, saveCols, saveHomeView, saveProfiles, type HomeView, type ProfilesState } from "./src/deckStorage";
import {
  DEFAULT_COLS,
  MAX_COLS,
  MAX_TILES_PER_PROFILE,
  MIN_COLS,
  TILE_COLORS,
  defaultButtons,
  isImageIcon,
  newButtonId,
  newPageId,
  newProfileId,
  profileForApp,
  type DeckButton,
} from "./src/buttons";
import { packDeck } from "./src/layout";
import { TileEditor } from "./src/TileEditor";
import { NamePrompt } from "./src/NamePrompt";
import { ProfileSettings } from "./src/ProfileSettings";
import { RunningApps } from "./src/RunningApps";
import { SnippetLibrary } from "./src/SnippetLibrary";
import { PanelScreen } from "./src/PanelScreen";
import { AndroidSheet } from "./src/AndroidSheet";
import { androidNative } from "./src/androidPhone";
import { useDevLink, devPanelClicks, type DevLink } from "./src/devLink";
import {
  loadSnippets,
  newSnippetId,
  saveSnippets,
  snippetTitle,
  snippetToTile,
  type Snippet,
} from "./src/snippets";
import { shadow } from "./src/theme";
import {
  MotionProvider,
  PressableScale,
  Reveal,
  animateLayout,
  seedFor,
  usePulse,
  useReduceMotion,
  useWiggle,
} from "./src/motion";

// How often the phone polls the host's focused app while Auto mode is on.
const FOREGROUND_POLL_MS = 1500;

const DEVICE_NAME = Platform.OS === "ios" ? "iPhone" : "Android phone";

const GRID_GAP = 10;
const COL_OPTIONS = Array.from({ length: MAX_COLS - MIN_COLS + 1 }, (_, i) => MIN_COLS + i);
// Sentinel used to place the "Add" tile inside the packed grid while editing.
const ADD_TILE: DeckButton = { id: "__add__", label: "", icon: "", action: { type: "url", target: "add" }, color: "", w: 1, h: 1 };

/** "⏱ 4:32" / "⏱ 45s" for an armed timer tile's caption. */
function fmtCountdown(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `⏱ ${m}:${String(s).padStart(2, "0")}` : `⏱ ${s}s`;
}

export default function App() {
  const [hosts, setHosts] = useState<PairingsState | "loading">("loading");
  // True while "Pair another computer" is open on top of an existing pairing.
  const [addingHost, setAddingHost] = useState(false);
  // What the app opens to (deck or panel); chosen in the deck's edit mode.
  const [homeView, setHomeView] = useState<HomeView>("deck");
  // Development deep links (src/devLink.ts; no-op in release builds).
  const [devView, setDevView] = useState<{ view: "deck" | "panel"; n: number } | null>(null);
  const hostsRef = useRef(hosts);
  hostsRef.current = hosts;
  const onDevLink = useCallback(async (link: DevLink) => {
    const info = link.pair as any;
    if (info?.proto === "spd2" && info.pid && info.hpk && info.host) {
      try {
        const p = await pair(info.host, info.port, info.pid, info.hpk, DEVICE_NAME);
        const cur = hostsRef.current;
        setHosts(await addPairing(cur === "loading" ? { pairings: [], activeKid: null } : cur, p));
        setAddingHost(false);
      } catch (e) {
        console.warn("[dev link] pairing failed", e);
      }
    }
    if (link.demo) {
      const cur = hostsRef.current;
      setHosts(await addPairing(cur === "loading" ? { pairings: [], activeKid: null } : cur, demoPairing()));
      setAddingHost(false);
    }
    if (link.view) setDevView((d) => ({ view: link.view!, n: (d?.n ?? 0) + 1 }));
    if (link.click) devPanelClicks.emit(link.click);
  }, []);
  useDevLink(onDevLink);

  useEffect(() => {
    // loadPairings never rejects, but belt-and-braces: the UI shows a spinner
    // until this resolves, so failing to set state at all would hang the launch.
    // The home view loads first (it never rejects), so the deck screen mounts
    // already knowing what to open to.
    loadHomeView()
      .then(setHomeView)
      .then(() => loadPairings())
      .then(setHosts)
      .catch(() => setHosts({ pairings: [], activeKid: null }));
  }, []);

  const changeHomeView = (v: HomeView) => {
    setHomeView(v);
    saveHomeView(v).catch(() => {});
  };

  if (hosts === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#38bdf8" />
        <StatusBar style="light" />
      </View>
    );
  }

  const active = hosts.pairings.find((p) => p.kid === hosts.activeKid) ?? null;

  const paired = async (p: Pairing) => {
    setHosts(await addPairing(hosts, p));
    setAddingHost(false);
  };

  return (
    <MotionProvider>
    <View style={styles.root}>
      {active && !addingHost ? (
        <DeckScreen
          key={`${active.kid}:${devView?.n ?? 0}`}
          initialView={devView?.view ?? homeView}
          homeView={homeView}
          onChangeHomeView={changeHomeView}
          pairing={active}
          hosts={hosts.pairings}
          activeKid={hosts.activeKid}
          onSwitchHost={async (kid) => setHosts(await setActivePairing(hosts, kid))}
          onRemoveHost={async (kid) => setHosts(await removePairing(hosts, kid))}
          onAddHost={() => setAddingHost(true)}
        />
      ) : (
        <PairScreen onPaired={paired} onCancel={active ? () => setAddingHost(false) : undefined} />
      )}
      <StatusBar style="light" />
    </View>
    </MotionProvider>
  );
}

function PairScreen({ onPaired, onCancel }: { onPaired: (p: Pairing) => Promise<void> | void; onCancel?: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [manualText, setManualText] = useState("");
  // The camera is an explicit step, not the default view. Before this, a granted
  // camera permission meant every launch opened straight into the scanner with
  // no way back — the landing screen below only ever rendered when permission
  // was *denied*, so there was nothing to go back to.
  const [scanning, setScanning] = useState(false);
  const handled = useRef(false);

  const doPair = useCallback(
    async (info: any): Promise<boolean> => {
      if (info?.proto !== "spd2" || !info.pid || !info.hpk || !info.host) {
        setError("That doesn’t look like DeskAssist pairing data.");
        return false;
      }
      try {
        const pairing = await pair(info.host, info.port, info.pid, info.hpk, DEVICE_NAME);
        await onPaired(pairing); // the App persists it (addPairing)
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      }
    },
    [onPaired],
  );

  const onScan = useCallback(
    async ({ data }: { data: string }) => {
      if (handled.current) return;
      let info: any;
      try {
        info = JSON.parse(data);
      } catch {
        return; // not our QR — keep scanning
      }
      handled.current = true;
      if (!(await doPair(info))) handled.current = false;
    },
    [doPair],
  );

  async function submitManual() {
    let info: any;
    try {
      info = JSON.parse(manualText.trim());
    } catch {
      setError("That isn't valid pairing data (paste the JSON from “Copy pairing data”).");
      return;
    }
    await doPair(info);
  }

  // Demo mode: a simulated Mac, so the whole app is usable with nothing
  // installed. Persisted like a real pairing, so it survives a relaunch and
  // "Unpair" exits it.
  const startDemo = useCallback(async () => {
    await onPaired(demoPairing());
  }, [onPaired]);

  // Manual entry — needed on the Simulator (no camera), handy as a fallback.
  if (manual) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Enter pairing data</Text>
        <Text style={styles.dim}>On the Mac app, click “Copy pairing data”, then paste it here.</Text>
        <TextInput
          style={styles.manualInput}
          value={manualText}
          onChangeText={setManualText}
          placeholder='{"proto":"spd2", ...}'
          placeholderTextColor="#5d6c86"
          autoCapitalize="none"
          autoCorrect={false}
          multiline
        />
        {error ? <Text style={styles.scanError}>{error}</Text> : null}
        <View style={styles.manualButtons}>
          <Pressable style={[styles.grantButton, styles.manualBtn]} onPress={submitManual}>
            <Text style={styles.grantText}>Pair</Text>
          </Pressable>
          <Pressable
            style={[styles.pill, styles.manualBtn]}
            onPress={() => {
              setManual(false);
              setError(null);
            }}
          >
            <Text style={styles.pillText}>Back</Text>
          </Pressable>
        </View>
        <Pressable onPress={startDemo}>
          <Text style={styles.linkText}>Explore the demo instead</Text>
        </Pressable>
      </View>
    );
  }

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#38bdf8" />
      </View>
    );
  }

  // Landing screen. Shown whether or not the camera has been granted, so it is
  // always the first thing seen and always reachable back from the scanner.
  if (!scanning) {
    const granted = permission.granted;
    return (
      <View style={styles.center}>
        {onCancel && (
          <Pressable style={styles.scanBack} onPress={onCancel} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={styles.scanBackText}>‹ Back</Text>
          </Pressable>
        )}
        <Reveal style={{ alignItems: "center" }}><Text style={styles.title}>Pair with your Mac</Text></Reveal>
        <Reveal delay={40} style={{ alignItems: "center" }}>
          <Text style={styles.dim}>
            {granted
              ? "Scan the QR code in the desktop app’s “Pair a phone” window."
              : "Pairing reads a QR code shown by the desktop app."}
          </Text>
        </Reveal>
        <Reveal delay={80} style={{ alignItems: "center" }}>
        <PressableScale
          scaleTo={0.96}
          accessibilityRole="button"
          style={styles.grantButton}
          onPress={async () => {
            setError(null);
            if (granted) {
              handled.current = false;
              setScanning(true);
              return;
            }
            const res = await requestPermission();
            // Go straight into the scanner if they just allowed it, so granting
            // still costs one tap rather than two.
            if (res?.granted) {
              handled.current = false;
              setScanning(true);
            }
          }}
        >
          {/* Apple 5.1.1(iv): a screen shown ahead of the system prompt must not
              push the user toward allowing. The button states what happens next
              ("Continue"), never what to answer. */}
          <Text style={styles.grantText}>{granted ? "Scan QR code" : "Continue"}</Text>
        </PressableScale>
        </Reveal>
        {error ? <Text style={styles.scanError}>{error}</Text> : null}
        {/* Once iOS stops offering the prompt, the only route to the camera is
            Settings — without this the scanner is simply unreachable. */}
        {!granted && permission && !permission.canAskAgain ? (
          <Pressable onPress={() => Linking.openSettings()}>
            <Text style={styles.settingsLink}>
              Camera access is off. Turn it on in Settings, or use the demo below.
            </Text>
          </Pressable>
        ) : null}
        <Reveal delay={120} style={{ alignItems: "center" }}>
          <PressableScale scaleTo={0.96} accessibilityRole="button" style={styles.demoButton} onPress={startDemo}>
            <Text style={styles.demoButtonText}>Explore the demo instead</Text>
          </PressableScale>
          <Text style={styles.demoNote}>No computer needed — try the whole app with a simulated Mac.</Text>
          <Pressable accessibilityRole="button" onPress={() => setManual(true)}>
            <Text style={styles.linkText}>Enter pairing data manually</Text>
          </Pressable>
        </Reveal>
      </View>
    );
  }

  const leaveScanner = () => {
    handled.current = false;
    setError(null);
    setScanning(false);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={onScan}
      />
      <View style={styles.scanOverlay}>
        <Pressable
          style={styles.scanBack}
          onPress={leaveScanner}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.scanBackText}>‹ Back</Text>
        </Pressable>
        <View style={styles.reticle} pointerEvents="none" />
        <Text style={styles.scanHint} pointerEvents="none">
          Point at the QR in the desktop app’s “Pair a phone” window
        </Text>
        {error ? (
          <Text style={styles.scanError} pointerEvents="none">
            {error}
          </Text>
        ) : null}
        <View style={styles.scanLinks}>
          <Pressable onPress={() => setManual(true)}>
            <Text style={styles.linkText}>Enter pairing data manually</Text>
          </Pressable>
          <Pressable onPress={startDemo}>
            <Text style={styles.linkTextStrong}>Explore the demo</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

type EditorState = null | "new" | DeckButton;

function DeckScreen({
  pairing,
  hosts,
  activeKid,
  onSwitchHost,
  onRemoveHost,
  onAddHost,
  initialView,
  homeView,
  onChangeHomeView,
}: {
  homeView: HomeView;
  onChangeHomeView: (v: HomeView) => void;
  pairing: Pairing;
  hosts: Pairing[];
  activeKid: string | null;
  onSwitchHost: (kid: string) => void;
  onRemoveHost: (kid: string) => void;
  onAddHost: () => void;
  initialView?: "deck" | "panel";
}) {
  const [state, setState] = useState<ProfilesState | null>(null);
  const [namePrompt, setNamePrompt] = useState<null | "add">(null);
  const [showSettings, setShowSettings] = useState(false);
  const [currentApp, setCurrentApp] = useState<string | null>(null);
  const [view, setView] = useState<"deck" | "apps" | "snippets" | "panel">(initialView ?? "deck");
  // Turned sideways on the Panel screen, the phone is a desk display: the
  // panel fills the screen and only a small way back stays on top.
  const win = useWindowDimensions();
  const immersive = view === "panel" && win.width > win.height;
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [runningApps, setRunningApps] = useState<{ apps: string[]; frontmost: string | null } | null>(null);
  const [appsLoading, setAppsLoading] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragFromRef = useRef<{ id: string; x: number; y: number; w: number; h: number } | null>(null);
  // The focused app we've already reacted to — makes auto-switch edge-triggered,
  // so a manual profile switch sticks until the focused app actually changes.
  const handledAppRef = useRef<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editor, setEditor] = useState<EditorState>(null);
  const [status, setStatus] = useState("Connecting…");
  const [ok, setOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [delaySec, setDelaySec] = useState("0");
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [cols, setCols] = useState(DEFAULT_COLS);
  const [gridW, setGridW] = useState(0);
  const reduced = useReduceMotion();
  const [hostStatus, setHostStatus] = useState<HostStatus | null>(null);
  const [showHosts, setShowHosts] = useState(false);
  const [showAndroid, setShowAndroid] = useState(false);
  const [showVolume, setShowVolume] = useState(false);
  const [showImport, setShowImport] = useState(false);
  // Armed timer tiles: tile id → epoch ms when it fires.
  const [timers, setTimers] = useState<Record<string, number>>({});
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    loadProfiles().then(setState);
    loadCols().then(setCols);
    loadSnippets().then(setSnippets);
  }, []);

  // The active profile (always defined once state loads — there's ≥1 profile).
  const active = state ? state.profiles.find((p) => p.id === state.activeId) ?? state.profiles[0] : null;
  const pages = active?.pages ?? [];
  const safeIdx = Math.min(pageIdx, Math.max(0, pages.length - 1));
  const deck = pages[safeIdx]?.buttons ?? [];
  const full = deck.length >= MAX_TILES_PER_PROFILE;
  // What the panel's Deck widget shows: the active profile's current page.
  const panelDeck = useMemo(() => ({ name: active?.name ?? "", tiles: deck }), [active?.name, deck]);
  const autoMode = state?.autoMode ?? false;

  function changeCols(n: number) {
    selectFeedback();
    setCols(n);
    saveCols(n);
  }

  useEffect(() => {
    hello(pairing, DEVICE_NAME)
      .then((r) => {
        setOk(true);
        setStatus(`Connected to ${r.host}`);
      })
      .catch((e) => {
        setOk(false);
        setStatus(`Can’t reach host — ${e.message}`);
      });
  }, [pairing]);

  // Auto mode: poll the host for its focused app on a timer.
  useEffect(() => {
    if (!autoMode) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const r = await foreground(pairing);
        if (!cancelled) setCurrentApp(r.app ?? null);
      } catch {
        // host momentarily unreachable — keep the last known app
      }
    };
    poll();
    const id = setInterval(poll, FOREGROUND_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [autoMode, pairing]);

  // Edge-triggered switch: when the focused app *changes* to one a profile maps,
  // activate that profile. No match → stay put. Paused while editing.
  useEffect(() => {
    if (!state || !autoMode || editing) {
      handledAppRef.current = currentApp; // stay synced so we don't snap on resume
      return;
    }
    if (currentApp === handledAppRef.current) return;
    handledAppRef.current = currentApp;
    const match = profileForApp(state.profiles, currentApp);
    if (match && match.id !== state.activeId) {
      const next = { ...state, activeId: match.id };
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState(next);
      setPageIdx(0);
      saveProfiles(next);
    }
  }, [currentApp, state, editing, autoMode]);

  // Continuously poll running apps — powers the Apps screen AND the live
  // running/frontmost dots on app tiles.
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const r = await fetchApps(pairing);
        if (!cancelled) setRunningApps({ apps: r.apps ?? [], frontmost: r.frontmost ?? null });
      } catch {
        // host momentarily unreachable — keep the last snapshot
      }
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pairing]);

  // Live host status (volume / now playing / recorded shortcut) — powers media
  // tiles, the now-playing strip, and the editor's "use recorded shortcut".
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const r = await fetchStatus(pairing);
        if (!cancelled) setHostStatus(r);
      } catch {
        // host momentarily unreachable — keep the last snapshot
      }
    };
    poll();
    const id = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pairing]);

  // Tick every half second while any timer tile is armed, so countdown
  // captions stay current.
  const hasTimers = Object.keys(timers).length > 0;
  useEffect(() => {
    if (!hasTimers) return;
    const id = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(id);
  }, [hasTimers]);

  // Fire due timers. Intentionally keyed on the tick, not on `timers`, so a
  // firing doesn't rebuild the interval above.
  useEffect(() => {
    if (!hasTimers) return;
    const due = Object.entries(timers).filter(([, at]) => at <= clock).map(([tid]) => tid);
    if (!due.length) return;
    setTimers((t) => {
      const next = { ...t };
      for (const tid of due) delete next[tid];
      return next;
    });
    for (const tile of pages.flatMap((pg) => pg.buttons)) {
      if (due.includes(tile.id) && tile.action.type === "timer") fireTimer(tile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock]);

  function persistState(next: ProfilesState) {
    setState(next);
    saveProfiles(next);
  }

  /** Replace the active page's tiles (animating the grid reflow). */
  function persistButtons(next: DeckButton[]) {
    if (!state || !active) return;
    animateLayout(reduced);
    const nextPages = active.pages.map((pg, i) => (i === safeIdx ? { ...pg, buttons: next } : pg));
    persistState({ ...state, profiles: state.profiles.map((p) => (p.id === active.id ? { ...p, pages: nextPages } : p)) });
  }

  function switchPage(i: number) {
    if (pages.length === 0) return;
    selectFeedback();
    animateLayout(reduced);
    setPageIdx((i % pages.length + pages.length) % pages.length);
  }

  function addPage() {
    if (!state || !active) return;
    selectFeedback();
    animateLayout(reduced);
    const nextPages = [...active.pages, { id: newPageId(), buttons: [] }];
    persistState({ ...state, profiles: state.profiles.map((p) => (p.id === active.id ? { ...p, pages: nextPages } : p)) });
    setPageIdx(nextPages.length - 1);
  }

  function confirmDeletePage() {
    if (!state || !active || active.pages.length <= 1) return;
    Alert.alert(`Delete page ${safeIdx + 1}?`, "Its tiles will be lost.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          animateLayout(reduced);
          const nextPages = active.pages.filter((_, i) => i !== safeIdx);
          persistState({ ...state, profiles: state.profiles.map((p) => (p.id === active.id ? { ...p, pages: nextPages } : p)) });
          setPageIdx(Math.max(0, safeIdx - 1));
        },
      },
    ]);
  }

  // Reorder the current page's tiles (drag-and-drop moves fromId to toId's slot).
  function reorderDeck(fromId: string, toId: string) {
    const fromI = deck.findIndex((b) => b.id === fromId);
    const toI = deck.findIndex((b) => b.id === toId);
    if (fromI < 0 || toI < 0 || fromI === toI) return;
    const copy = deck.slice();
    const [item] = copy.splice(fromI, 1);
    copy.splice(toI, 0, item);
    persistButtons(copy);
  }

  async function refreshApps() {
    setAppsLoading(true);
    try {
      const r = await fetchApps(pairing);
      setRunningApps({ apps: r.apps ?? [], frontmost: r.frontmost ?? null });
    } catch {
      // keep the last snapshot
    } finally {
      setAppsLoading(false);
    }
  }

  // Bring a running app to the front (sends an `app` action).
  async function focusAppByName(name: string) {
    tapFeedback();
    if (busy) return;
    setBusy(true);
    setStatus(`Focusing ${name}…`);
    try {
      const r = await sendAction(pairing, name, { type: "app", target: name });
      setOk(r.ok);
      resultFeedback(r.ok);
      setStatus(r.ok ? `${name} ✓` : `${name}: ${r.error ?? "failed"}`);
    } catch (e) {
      setOk(false);
      resultFeedback(false);
      setStatus(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  // Pin a running app as a tile in the active profile.
  function pinApp(name: string) {
    if (!active) return;
    if (deck.length >= MAX_TILES_PER_PROFILE) {
      setOk(false);
      setStatus(`Page is full — ${MAX_TILES_PER_PROFILE} tiles max`);
      return;
    }
    const tile: DeckButton = {
      id: newButtonId(),
      label: name,
      icon: "🖥️",
      color: TILE_COLORS[deck.length % TILE_COLORS.length].color,
      action: { type: "app", target: name },
    };
    persistButtons([...deck, tile]);
    setOk(true);
    setStatus(`Pinned ${name} to “${active.name}”`);
  }

  function toggleAuto() {
    if (!state) return;
    selectFeedback();
    handledAppRef.current = null; // re-evaluate the focused app when turning on
    const next = { ...state, autoMode: !state.autoMode };
    persistState(next);
    if (!next.autoMode) setCurrentApp(null);
  }

  function switchProfile(id: string) {
    if (!state) return;
    selectFeedback();
    animateLayout(reduced);
    persistState({ ...state, activeId: id });
    setPageIdx(0);
  }

  function submitName(name: string) {
    if (!state) return;
    const id = newProfileId();
    persistState({ ...state, profiles: [...state.profiles, { id, name, pages: [{ id: newPageId(), buttons: [] }], apps: [] }], activeId: id });
    setNamePrompt(null);
    setPageIdx(0);
  }

  function saveSettings(patch: { name: string; apps: string[] }) {
    if (!state || !active) return;
    persistState({
      ...state,
      profiles: state.profiles.map((p) => (p.id === active.id ? { ...p, name: patch.name, apps: patch.apps } : p)),
    });
    setShowSettings(false);
  }

  function confirmDeleteProfile() {
    if (!state || !active || state.profiles.length <= 1) return;
    Alert.alert(`Delete “${active.name}”?`, "Its tiles will be lost.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          const profiles = state.profiles.filter((p) => p.id !== active.id);
          persistState({ ...state, profiles, activeId: profiles[0].id });
          setPageIdx(0);
          setShowSettings(false);
        },
      },
    ]);
  }

  async function press(tile: DeckButton): Promise<{ ok: boolean; error?: string }> {
    tapFeedback(); // crisp tap the instant the tile registers the press
    if (editing) {
      setEditor(tile);
      return { ok: true };
    }
    if (tile.action.type === "timer") {
      toggleTimer(tile);
      return { ok: true };
    }
    if (tile.action.type === "media" && tile.action.command === "setvol") {
      setShowVolume(true);
      return { ok: true };
    }
    if (busy) return { ok: false, error: "busy" };
    setBusy(true);
    setStatus(`Sending ${tile.label}…`);
    try {
      const r = await sendAction(pairing, tile.label, tile.action);
      setOk(r.ok);
      resultFeedback(r.ok);
      setStatus(r.ok ? `${tile.label} ✓` : `${tile.label}: ${r.error ?? "failed"}`);
      return { ok: r.ok, error: r.error };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      setOk(false);
      resultFeedback(false);
      setStatus(`${tile.label}: ${error}`);
      return { ok: false, error };
    } finally {
      setBusy(false);
    }
  }

  /** Fire an armed timer tile's inner action (its countdown reached zero). */
  async function fireTimer(tile: DeckButton) {
    if (tile.action.type !== "timer") return;
    setStatus(`⏱ ${tile.label}: firing…`);
    try {
      const r = await sendAction(pairing, tile.label, tile.action.inner);
      setOk(r.ok);
      resultFeedback(r.ok);
      setStatus(r.ok ? `⏱ ${tile.label} ✓` : `${tile.label}: ${r.error ?? "failed"}`);
    } catch (e) {
      setOk(false);
      resultFeedback(false);
      setStatus(`${tile.label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Arm a timer tile, or cancel it if it's already counting down. */
  function toggleTimer(tile: DeckButton) {
    if (tile.action.type !== "timer") return;
    if (timers[tile.id]) {
      setTimers((t) => {
        const next = { ...t };
        delete next[tile.id];
        return next;
      });
      setStatus(`⏱ ${tile.label} cancelled`);
      return;
    }
    const seconds = tile.action.seconds;
    setClock(Date.now());
    setTimers((t) => ({ ...t, [tile.id]: Date.now() + seconds * 1000 }));
    setStatus(`⏱ ${tile.label} in ${seconds}s — tap again to cancel`);
  }

  /** Send a media action that has no tile press behind it (now-playing strip /
   *  volume sheet), then nudge the status poll so the UI catches up fast. */
  async function sendMedia(label: string, action: DeckButton["action"]) {
    try {
      const r = await sendAction(pairing, label, action);
      setOk(r.ok);
      if (!r.ok) setStatus(`${label}: ${r.error ?? "failed"}`);
      const s = await fetchStatus(pairing);
      setHostStatus(s);
    } catch (e) {
      setOk(false);
      setStatus(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function clearCountdown() {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setCountdown(null);
  }

  useEffect(() => clearCountdown, []); // stop any pending countdown on unmount

  /** Type `value` on the host. Shared by the composer and the snippet library. */
  async function sendTextValue(value: string, { clearDraft = false } = {}) {
    if (busy || !value.trim()) return;
    tapFeedback();
    setBusy(true);
    setStatus("Sending text…");
    try {
      const r = await sendAction(pairing, "Text", { type: "text", text: value });
      setOk(r.ok);
      resultFeedback(r.ok);
      const shown = value.replace(/\s+/g, " ").trim();
      setStatus(r.ok ? `Sent “${shown.length > 24 ? shown.slice(0, 24) + "…" : shown}”` : `Text: ${r.error ?? "failed"}`);
      if (r.ok && clearDraft) setTextDraft("");
    } catch (e) {
      setOk(false);
      resultFeedback(false);
      setStatus(`Text: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function sendTextNow() {
    return sendTextValue(textDraft, { clearDraft: true });
  }

  // Tap Send: if a delay is set, count down first (tap again to cancel). The
  // delay is the whole point of the feature — it's the window in which you go
  // click the app on your Mac that should receive the typing.
  function startSend(value: string, clearDraft: boolean) {
    if (countdown !== null) {
      clearCountdown();
      setStatus("Send cancelled");
      return;
    }
    if (busy || !value.trim()) return;
    let remaining = Math.min(60, Math.max(0, parseInt(delaySec, 10) || 0));
    if (remaining <= 0) {
      sendTextValue(value, { clearDraft });
      return;
    }
    setCountdown(remaining);
    setStatus(`Sending in ${remaining}s… (focus the target on your Mac)`);
    countdownRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        sendTextValue(value, { clearDraft });
      } else {
        setCountdown(remaining);
        setStatus(`Sending in ${remaining}s…`);
      }
    }, 1000);
  }

  function onSendPress() {
    startSend(textDraft, true);
  }

  function persistSnippets(next: Snippet[]) {
    setSnippets(next);
    saveSnippets(next);
  }

  /** Send a snippet, then return to the deck so the countdown's Cancel is reachable. */
  function sendSnippet(s: Snippet) {
    setView("deck");
    startSend(s.text, false);
  }

  function saveSnippet(s: Snippet) {
    const idx = snippets.findIndex((x) => x.id === s.id);
    persistSnippets(idx >= 0 ? snippets.map((x) => (x.id === s.id ? s : x)) : [...snippets, s]);
  }

  function deleteSnippet(s: Snippet) {
    persistSnippets(snippets.filter((x) => x.id !== s.id));
  }

  /** Promote a snippet onto the active deck page as a text tile. */
  function pinSnippet(s: Snippet) {
    if (full) {
      selectFeedback();
      setOk(false);
      setStatus(`Page ${safeIdx + 1} is full — add a page or free a tile.`);
      return;
    }
    selectFeedback();
    persistButtons([...deck, snippetToTile(s)]);
    setView("deck");
    setOk(true);
    setStatus(`Pinned “${snippetTitle(s)}”`);
  }

  /** Save whatever is in the composer as a snippet, without sending it. */
  function saveDraftAsSnippet() {
    const text = textDraft.trim();
    if (!text) return;
    selectFeedback();
    persistSnippets([...snippets, { id: newSnippetId(), label: "", text, createdAt: Date.now() }]);
    setTextDraft("");
    setOk(true);
    setStatus("Saved to snippets");
  }

  function saveTile(tile: DeckButton) {
    const list = deck;
    const idx = list.findIndex((b) => b.id === tile.id);
    if (idx < 0 && list.length >= MAX_TILES_PER_PROFILE) {
      setOk(false);
      setStatus(`Profile is full — ${MAX_TILES_PER_PROFILE} tiles max. Add another profile.`);
      setEditor(null);
      return;
    }
    persistButtons(idx >= 0 ? list.map((b) => (b.id === tile.id ? tile : b)) : [...list, tile]);
    setEditor(null);
  }

  function deleteTile(tile: DeckButton) {
    persistButtons(deck.filter((b) => b.id !== tile.id));
    setEditor(null);
  }

  function confirmReset() {
    if (!active) return;
    Alert.alert("Reset page?", "Restore the default tiles on this page. Its tiles will be lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Reset", style: "destructive", onPress: () => persistButtons(defaultButtons) },
    ]);
  }

  if (!state || !active) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#38bdf8" />
      </View>
    );
  }

  const cellSize = gridW > 0 ? (gridW - GRID_GAP * (cols - 1)) / cols : 0;
  const items = editing && !full ? [...deck, ADD_TILE] : deck;
  const { placements, rows } = packDeck(items, cols);
  const gridHeight = cellSize > 0 ? rows * cellSize + Math.max(0, rows - 1) * GRID_GAP : 0;
  const frontLower = runningApps?.frontmost?.toLowerCase() ?? null;

  function onPickUp(id: string) {
    const pl = placements.find((pp) => pp.tile.id === id);
    if (!pl) return;
    tapFeedback(); // a "lift" tick when a tile is picked up for reordering
    dragFromRef.current = { id, x: pl.x, y: pl.y, w: pl.w, h: pl.h };
    setDragId(id);
  }

  // Drop: map the finger's grid-local position to the tile under it, then reorder.
  function onDrop(dx: number, dy: number) {
    const from = dragFromRef.current;
    dragFromRef.current = null;
    setDragId(null);
    if (!from) return;
    const step = cellSize + GRID_GAP;
    const cx = from.x * step + (from.w * cellSize + (from.w - 1) * GRID_GAP) / 2 + dx;
    const cy = from.y * step + (from.h * cellSize + (from.h - 1) * GRID_GAP) / 2 + dy;
    const target = placements.find((pl) => {
      if (pl.tile.id === "__add__" || pl.tile.id === from.id) return false;
      const left = pl.x * step;
      const top = pl.y * step;
      const w = pl.w * cellSize + (pl.w - 1) * GRID_GAP;
      const h = pl.h * cellSize + (pl.h - 1) * GRID_GAP;
      return cx >= left && cx <= left + w && cy >= top && cy <= top + h;
    });
    if (target) reorderDeck(from.id, target.tile.id);
  }

  return (
    <View style={[styles.deck, immersive && styles.deckImmersive]}>
      {!immersive && (
      <View style={styles.header}>
        {/* Own row: the status line reports every send result and must never be
            squeezed out by the controls below it. */}
        <View style={styles.titleRow}>
          <Text style={styles.title}>DeskAssist</Text>
          <View style={styles.statusRow}>
            <ConnDot ok={ok} />
            <Text style={[styles.status, { color: ok ? "#8a99b2" : "#fca5a5" }]} numberOfLines={1}>
              {status}
            </Text>
          </View>
        </View>
        <View style={styles.headerButtons}>
          {view !== "deck" ? (
            <>
              {view === "panel" && androidNative && (
                <PressableScale style={styles.pill} accessibilityRole="button" accessibilityLabel="Android panel settings" onPress={() => { selectFeedback(); setShowAndroid(true); }}>
                  <Text style={styles.pillText}>📱</Text>
                </PressableScale>
              )}
              <PressableScale style={styles.pill} accessibilityRole="button" accessibilityLabel="Back to deck" onPress={() => { selectFeedback(); animateLayout(reduced); setView("deck"); }}>
                <Text style={styles.pillText}>← Deck</Text>
              </PressableScale>
            </>
          ) : (
            <>
              {!editing && (
                <PressableScale style={styles.pill} accessibilityRole="button" accessibilityLabel="Running apps" onPress={() => { selectFeedback(); animateLayout(reduced); setView("apps"); }}>
                  <Text style={styles.pillText}>🖥</Text>
                </PressableScale>
              )}
              {!editing && (
                <PressableScale style={styles.pill} accessibilityRole="button" accessibilityLabel="Panel" onPress={() => { selectFeedback(); animateLayout(reduced); setView("panel"); }}>
                  <Text style={styles.pillText}>Panel</Text>
                </PressableScale>
              )}
              {!editing && (
                <PressableScale style={styles.pill} accessibilityRole="button" onPress={() => { selectFeedback(); animateLayout(reduced); setView("snippets"); }}>
                  <Text style={styles.pillText}>Snippets</Text>
                </PressableScale>
              )}
              <PressableScale style={[styles.pill, autoMode && styles.pillActive]} accessibilityRole="switch" accessibilityState={{ checked: autoMode }} accessibilityLabel="Auto mode" onPress={toggleAuto}>
                <Text style={[styles.pillText, autoMode && styles.pillTextActive]}>{autoMode ? "🪄 Auto" : "Auto"}</Text>
              </PressableScale>
              <PressableScale style={[styles.pill, editing && styles.pillActive]} accessibilityRole="button" onPress={() => { selectFeedback(); animateLayout(reduced); setEditing((e) => !e); }}>
                <Text style={[styles.pillText, editing && styles.pillTextActive]}>{editing ? "Done" : "Edit"}</Text>
              </PressableScale>
              {/* Unpair is a management action, so it lives in edit mode. Demo
                  sessions get their own exit via the banner below. */}
              {(editing || hosts.length > 1) && (
                <PressableScale style={styles.pill} accessibilityRole="button" accessibilityLabel="Computers" onPress={() => { selectFeedback(); setShowHosts(true); }}>
                  <Text style={styles.pillText}>💻{hosts.length > 1 ? ` ${hosts.length}` : ""}</Text>
                </PressableScale>
              )}
            </>
          )}
        </View>
      </View>
      )}

      {/* Demo sessions say so, on every screen, for as long as they last — and
          the banner itself is the way out, so leaving the demo never means
          hunting for a control. */}
      {isDemo(pairing) && !immersive && (
        <PressableScale scaleTo={0.98} style={styles.demoBanner} accessibilityRole="button" onPress={() => { selectFeedback(); onAddHost(); }}>
          <Text style={styles.demoBannerText} numberOfLines={2}>
            Demo — a simulated Mac. Nothing is actually sent.
          </Text>
          <Text style={styles.demoBannerLink}>Connect your own Mac →</Text>
        </PressableScale>
      )}

      {view === "panel" ? (
        <Reveal style={{ flex: 1 }}>
          <PanelScreen
            immersive={immersive}
            pairing={pairing}
            deck={panelDeck}
            onDeckPress={press}
            hosts={hosts.map((h) => ({ id: h.kid, name: h.name, active: h.kid === activeKid }))}
            onSwitchHost={onSwitchHost}
          />
        </Reveal>
      ) : view === "apps" ? (
        <Reveal style={{ flex: 1 }}>
        <RunningApps
          data={runningApps}
          onFocus={focusAppByName}
          onPin={pinApp}
          full={full}
          onRefresh={refreshApps}
          loading={appsLoading}
        />
        </Reveal>
      ) : view === "snippets" ? (
        <Reveal style={{ flex: 1 }}>
        <SnippetLibrary
          snippets={snippets}
          busy={busy}
          full={full}
          onSend={sendSnippet}
          onSave={saveSnippet}
          onDelete={deleteSnippet}
          onPin={pinSnippet}
        />
        </Reveal>
      ) : (
      <>
      {/* Profile switcher: tap to switch; in edit mode, tap the active one for settings. */}
      <View style={styles.profileRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileRowContent}>
          {state.profiles.map((p) => {
            const isActive = p.id === active.id;
            const auto = autoMode && !!p.apps?.length;
            return (
              <PressableScale
                key={p.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`Profile ${p.name}`}
                onPress={() =>
                  editing && isActive ? (selectFeedback(), setShowSettings(true)) : switchProfile(p.id)
                }
                style={[styles.profilePill, isActive && styles.profilePillActive]}
              >
                <Text style={[styles.profilePillText, isActive && styles.profilePillTextActive]} numberOfLines={1}>
                  {auto ? "🪄 " : ""}
                  {p.name}
                  {editing && isActive ? "  ⚙" : ""}
                </Text>
              </PressableScale>
            );
          })}
          {editing && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="New profile"
              onPress={() => {
                selectFeedback();
                setNamePrompt("add");
              }}
              style={styles.profileAddPill}
            >
              <Text style={styles.profileAddText}>＋ Profile</Text>
            </PressableScale>
          )}
        </ScrollView>
      </View>

      {/* Now playing on the host — tap to play/pause. */}
      {hostStatus?.media ? (
        <PressableScale
          scaleTo={0.98}
          style={styles.nowPlaying}
          accessibilityRole="button"
          accessibilityLabel="Play or pause"
          onPress={() => { selectFeedback(); sendMedia("Play/Pause", { type: "media", command: "playpause" }); }}
        >
          <Text style={styles.nowPlayingIcon}>{hostStatus.media.state === "playing" ? "♫" : "⏸"}</Text>
          <Text style={styles.nowPlayingText} numberOfLines={1}>
            {hostStatus.media.track}
            {hostStatus.media.artist ? ` — ${hostStatus.media.artist}` : ""}
          </Text>
          <Text style={styles.nowPlayingApp}>{hostStatus.media.app}</Text>
        </PressableScale>
      ) : null}

      {/* Live "intuitive mode" indicator: what's focused → which profile it maps to. */}
      {autoMode && (
        <View style={styles.fgRow}>
          <Text style={styles.fgText} numberOfLines={1}>
            🖥{"  "}
            {currentApp
              ? `${currentApp} → ${profileForApp(state.profiles, currentApp)?.name ?? "no profile (staying put)"}`
              : "Waiting for your computer…"}
          </Text>
        </View>
      )}

      {!editing && (
        <View style={styles.sendArea}>
          <View style={styles.sendRow}>
            <TextInput
              style={styles.sendInput}
              value={textDraft}
              onChangeText={setTextDraft}
              placeholder="Type text to send to your Mac…"
              placeholderTextColor="#6b7a94"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="send"
              onSubmitEditing={onSendPress}
              editable={countdown === null}
            />
            {/* Keep what you just typed without sending it. */}
            {countdown === null && !!textDraft.trim() && (
              <Pressable style={styles.saveSnipBtn} onPress={saveDraftAsSnippet}>
                <Text style={styles.saveSnipText}>✎</Text>
              </Pressable>
            )}
            <PressableScale
              scaleTo={0.94}
              accessibilityRole="button"
              style={[
                styles.sendBtn,
                countdown !== null && styles.cancelBtn,
                countdown === null && (busy || !textDraft.trim()) && styles.sendBtnDisabled,
              ]}
              onPress={onSendPress}
              disabled={countdown === null && (busy || !textDraft.trim())}
            >
              <Text style={styles.sendBtnText}>{countdown !== null ? `Cancel ${countdown}s` : "Send"}</Text>
            </PressableScale>
          </View>
          <View style={styles.delayRow}>
            <Text style={styles.delayLabel}>Delay</Text>
            <TextInput
              style={styles.delayInput}
              value={delaySec}
              onChangeText={(t) => setDelaySec(t.replace(/[^0-9]/g, "").slice(0, 2))}
              keyboardType="number-pad"
              maxLength={2}
            />
            <Text style={styles.delayLabel}>sec before send</Text>
            <View style={{ flex: 1 }} />
            {["3", "5", "10"].map((s) => (
              <Pressable key={s} onPress={() => { selectFeedback(); setDelaySec(s); }} style={[styles.delayChip, delaySec === s && styles.delayChipActive]}>
                <Text style={[styles.delayChipText, delaySec === s && styles.delayChipTextActive]}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {editing && (
        <View style={styles.colsRow}>
          <Text style={styles.delayLabel}>Layout</Text>
          {COL_OPTIONS.map((c) => (
            <Pressable key={c} onPress={() => changeCols(c)} style={[styles.delayChip, cols === c && styles.delayChipActive]}>
              <Text style={[styles.delayChipText, cols === c && styles.delayChipTextActive]}>{c} wide</Text>
            </Pressable>
          ))}
        </View>
      )}

      {editing && (
        <View style={styles.colsRow} accessibilityRole="radiogroup" accessibilityLabel="Opens to">
          <Text style={styles.delayLabel}>Opens to</Text>
          {([["deck", "Deck"], ["panel", "Panel"]] as const).map(([v, label]) => (
            <Pressable
              key={v}
              accessibilityRole="radio"
              accessibilityState={{ checked: homeView === v }}
              onPress={() => { selectFeedback(); onChangeHomeView(v); }}
              style={[styles.delayChip, homeView === v && styles.delayChipActive]}
            >
              <Text style={[styles.delayChipText, homeView === v && styles.delayChipTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView contentContainerStyle={styles.gridScroll} scrollEnabled={!editing}>
        <View style={{ height: gridHeight }} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
          {cellSize > 0 &&
            placements.map((p, i) => {
              const box = {
                position: "absolute" as const,
                left: p.x * (cellSize + GRID_GAP),
                top: p.y * (cellSize + GRID_GAP),
                width: p.w * cellSize + (p.w - 1) * GRID_GAP,
                height: p.h * cellSize + (p.h - 1) * GRID_GAP,
              };
              if (p.tile.id === "__add__") {
                return (
                  <View key="__add__" style={box}>
                    <PressableScale style={styles.addTile} accessibilityRole="button" accessibilityLabel="Add tile" onPress={() => { selectFeedback(); setEditor("new"); }}>
                      <Text style={styles.addPlus}>＋</Text>
                      <Text style={styles.addLabel}>Add</Text>
                    </PressableScale>
                  </View>
                );
              }
              const tile = p.tile;
              const target = tile.action.type === "app" ? tile.action.target.toLowerCase() : null;
              const running = !!target && !!runningApps?.apps.some((a) => a.toLowerCase() === target);
              const frontmost = !!target && frontLower === target;
              const timerAt = timers[tile.id];
              const caption =
                tile.action.type === "timer" && timerAt
                  ? fmtCountdown(Math.max(0, Math.ceil((timerAt - clock) / 1000)))
                  : tile.action.type === "media" && tile.action.command === "setvol" && hostStatus
                    ? hostStatus.muted
                      ? "muted"
                      : hostStatus.volume !== null
                        ? `${hostStatus.volume}%`
                        : null
                    : null;
              return (
                <TileCell
                  key={tile.id}
                  tile={tile}
                  box={box}
                  order={i}
                  caption={caption}
                  editing={editing}
                  dragging={dragId === tile.id}
                  running={running}
                  frontmost={frontmost}
                  onPress={press}
                  onDelete={deleteTile}
                  onPickUp={onPickUp}
                  onDrop={onDrop}
                />
              );
            })}
        </View>
      </ScrollView>

      {(pages.length > 1 || editing) && (
        <View style={styles.pageRow}>
          <PressableScale accessibilityRole="button" accessibilityLabel="Previous page" onPress={() => switchPage(safeIdx - 1)} disabled={pages.length <= 1} style={[styles.pageArrow, pages.length <= 1 && styles.pageArrowOff]}>
            <Text style={styles.pageArrowText}>‹</Text>
          </PressableScale>
          <View style={styles.pageDots}>
            {pages.map((pg, i) => (
              <Pressable key={pg.id} onPress={() => switchPage(i)} style={[styles.pageDot, i === safeIdx && styles.pageDotActive]} />
            ))}
            {editing && (
              <Pressable onPress={addPage} style={styles.pageAdd}>
                <Text style={styles.pageAddText}>＋</Text>
              </Pressable>
            )}
          </View>
          <PressableScale accessibilityRole="button" accessibilityLabel="Next page" onPress={() => switchPage(safeIdx + 1)} disabled={pages.length <= 1} style={[styles.pageArrow, pages.length <= 1 && styles.pageArrowOff]}>
            <Text style={styles.pageArrowText}>›</Text>
          </PressableScale>
        </View>
      )}

      {editing && (
        <View style={styles.editFooter}>
          <Pressable style={styles.resetButton} onPress={() => { selectFeedback(); setShowImport(true); }}>
            <Text style={styles.resetText}>Import profile</Text>
          </Pressable>
          <Pressable style={styles.resetButton} onPress={confirmReset}>
            <Text style={styles.resetText}>Reset page</Text>
          </Pressable>
          {pages.length > 1 && (
            <Pressable style={styles.resetButton} onPress={confirmDeletePage}>
              <Text style={styles.resetText}>Delete page</Text>
            </Pressable>
          )}
          {state.profiles.length > 1 && (
            <Pressable style={styles.resetButton} onPress={confirmDeleteProfile}>
              <Text style={styles.resetText}>Delete profile</Text>
            </Pressable>
          )}
        </View>
      )}
      </>
      )}

      {editor !== null && (
        <TileEditor
          initial={editor === "new" ? null : editor}
          maxW={cols}
          recordedCombo={hostStatus?.recordedCombo ?? null}
          onSave={saveTile}
          onCancel={() => setEditor(null)}
          onDelete={editor === "new" ? undefined : () => deleteTile(editor)}
        />
      )}

      {namePrompt === "add" && (
        <NamePrompt
          title="New profile"
          initial={`Profile ${state.profiles.length + 1}`}
          confirmLabel="Create"
          onSubmit={submitName}
          onCancel={() => setNamePrompt(null)}
        />
      )}

      {showSettings && (
        <ProfileSettings
          profile={active}
          currentApp={currentApp}
          canDelete={state.profiles.length > 1}
          onSave={saveSettings}
          onDelete={confirmDeleteProfile}
          onCancel={() => setShowSettings(false)}
        />
      )}

      {showAndroid && <AndroidSheet pairing={pairing} onClose={() => setShowAndroid(false)} />}
      {showHosts && (
        <HostsSheet
          hosts={hosts}
          activeKid={activeKid}
          onSelect={(kid) => {
            selectFeedback();
            onSwitchHost(kid);
            setShowHosts(false);
          }}
          onRemove={(kid) => {
            onRemoveHost(kid);
            if (hosts.length <= 1) setShowHosts(false); // that was the last one — back to pairing
          }}
          onAdd={() => {
            setShowHosts(false);
            onAddHost();
          }}
          onClose={() => setShowHosts(false)}
        />
      )}

      {showVolume && (
        <VolumeSheet
          volume={hostStatus?.volume ?? null}
          muted={hostStatus?.muted ?? false}
          onSetVolume={(v) => {
            setHostStatus((s) => (s ? { ...s, volume: v, muted: false } : s));
            sendMedia("Volume", { type: "media", command: "setvol", value: v });
          }}
          onToggleMute={() => {
            setHostStatus((s) => (s ? { ...s, muted: !s.muted } : s));
            sendMedia("Mute", { type: "media", command: "mute" });
          }}
          onClose={() => setShowVolume(false)}
        />
      )}

      {showImport && (
        <ImportProfileSheet
          onImport={(p) => {
            if (!state) return;
            persistState({ ...state, profiles: [...state.profiles, p], activeId: p.id });
            setPageIdx(0);
            setShowImport(false);
            setOk(true);
            setStatus(`Imported “${p.name}”`);
          }}
          onClose={() => setShowImport(false)}
        />
      )}
      {immersive && (
        <View style={styles.immersiveBar} pointerEvents="box-none">
          {androidNative && (
            <PressableScale style={styles.immersivePill} accessibilityRole="button" accessibilityLabel="Android panel settings" onPress={() => { selectFeedback(); setShowAndroid(true); }}>
              <Text style={styles.immersivePillText}>📱</Text>
            </PressableScale>
          )}
          <PressableScale style={styles.immersivePill} accessibilityRole="button" accessibilityLabel="Back to deck" onPress={() => { selectFeedback(); animateLayout(reduced); setView("deck"); }}>
            <Text style={styles.immersivePillText}>← Deck</Text>
          </PressableScale>
        </View>
      )}
      <StatusBar hidden={immersive} style="light" />
    </View>
  );
}

// Live connection indicator next to the status line: green when the last
// exchange succeeded, red and pulsing while the host is unreachable.
function ConnDot({ ok }: { ok: boolean }) {
  const pulse = usePulse(!ok);
  return <Animated.View style={[styles.connDot, { backgroundColor: ok ? "#34d399" : "#fb7185", opacity: pulse }]} />;
}

// One grid tile: press to send/edit, delete badge, live running/frontmost dot,
// and PanResponder drag-to-reorder (claims only after the finger moves, so a tap
// still opens the editor). Press feedback is a spring scale; edit mode wiggles
// the tile (home-screen style) so draggability is visible.
function TileCell({
  tile,
  box,
  order,
  caption,
  editing,
  dragging,
  running,
  frontmost,
  onPress,
  onDelete,
  onPickUp,
  onDrop,
}: {
  tile: DeckButton;
  box: ViewStyle;
  order: number;
  caption?: string | null;
  editing: boolean;
  dragging: boolean;
  running: boolean;
  frontmost: boolean;
  onPress: (t: DeckButton) => void;
  onDelete: (t: DeckButton) => void;
  onPickUp: (id: string) => void;
  onDrop: (dx: number, dy: number) => void;
}) {
  const pan = useRef(new Animated.ValueXY()).current;
  const pressScale = useRef(new Animated.Value(1)).current;
  const wiggle = useWiggle(editing && !dragging, seedFor(tile.id));
  const dotPulse = usePulse(frontmost && !editing);

  // The responder is created once per tile; this ref keeps its callbacks
  // current so a parent re-render can never reset an in-flight gesture.
  const live = useRef({ editing, onPickUp, onDrop });
  live.current = { editing, onPickUp, onDrop };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => live.current.editing && (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8),
        // Capture the drag before the inner Pressable so reorder wins once the
        // finger moves (a tap, with no move, still falls through = edit).
        onMoveShouldSetPanResponderCapture: (_, g) => live.current.editing && (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8),
        onPanResponderGrant: () => live.current.onPickUp(tile.id),
        onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          live.current.onDrop(g.dx, g.dy);
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, speed: 24, bounciness: 7, useNativeDriver: false }).start();
        },
        onPanResponderTerminate: () => {
          live.current.onDrop(0, 0);
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, speed: 24, bounciness: 7, useNativeDriver: false }).start();
        },
      }),
    [pan, tile.id],
  );

  const springTo = (v: number) =>
    Animated.spring(pressScale, { toValue: v, speed: 40, bounciness: 6, useNativeDriver: true }).start();

  return (
    <Animated.View
      style={[
        box,
        styles.tileWrap,
        { transform: [...pan.getTranslateTransform(), { scale: dragging ? 1.06 : 1 }] },
        dragging && styles.tileCellDragging,
      ]}
      {...responder.panHandlers}
    >
      <Reveal delay={Math.min(order, 11) * 28} style={styles.tileFill}>
        <Animated.View style={[styles.tileFill, { transform: [{ scale: pressScale }, { rotate: wiggle.rotate }] }]}>
          <Pressable
            style={[styles.tile, { backgroundColor: tile.color }, frontmost && !editing && styles.tileFrontmost]}
            onPress={() => onPress(tile)}
            onPressIn={() => springTo(0.93)}
            onPressOut={() => springTo(1)}
            accessibilityRole="button"
            accessibilityLabel={editing ? `Edit tile ${tile.label}` : tile.label}
          >
            <View style={styles.tileSheen} pointerEvents="none" />
            {!editing && running && (
              <Animated.View style={[styles.runDot, frontmost && styles.runDotFront, { opacity: dotPulse }]} />
            )}
            {isImageIcon(tile) ? (
              <Image source={{ uri: tile.icon }} style={styles.tileImage} resizeMode="cover" alt="" />
            ) : (
              <Text style={[styles.tileIcon, tile.iconType === "text" && styles.tileIconText]} numberOfLines={1}>
                {tile.icon}
              </Text>
            )}
            <Text style={styles.tileLabel} numberOfLines={1}>
              {tile.label}
            </Text>
            {caption ? (
              <Text style={styles.tileCaption} numberOfLines={1}>
                {caption}
              </Text>
            ) : null}
          </Pressable>
        </Animated.View>
      </Reveal>
      {editing && (
        <Pressable
          style={styles.badge}
          onPress={() => onDelete(tile)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${tile.label}`}
        >
          <Text style={styles.badgeText}>✕</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#070b14" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#070b14", padding: 24, gap: 12 },
  // paddingBottom keeps bottom-anchored content (the Apps/Snippets hint lines)
  // clear of the home indicator.
  deck: { flex: 1, paddingTop: 64, paddingHorizontal: 16, paddingBottom: 24 },
  // Landscape panel: edge to edge (the page keeps clear of the camera and home bar itself).
  deckImmersive: { paddingTop: 0, paddingHorizontal: 0, paddingBottom: 0 },
  immersiveBar: { position: "absolute", right: 86, bottom: Platform.OS === "ios" ? 16 : 6, flexDirection: "row", gap: 8 },
  immersivePill: { backgroundColor: "rgba(20,20,23,0.72)", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  immersivePillText: { color: "rgba(255,255,255,0.82)", fontSize: 12, fontWeight: "500" },
  // Two stacked rows: identity/status, then controls. Keeping them on separate
  // rows means neither can crowd the other out as controls come and go.
  header: { flexDirection: "column", marginBottom: 16, gap: 12 },
  titleRow: { gap: 2 },
  headerButtons: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-start", gap: 8 },
  title: { color: "#e8eef9", fontSize: 22, fontWeight: "800", letterSpacing: 0.2 },
  dim: { color: "#8a99b2", textAlign: "center" },
  status: { fontSize: 13, flexShrink: 1 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 5 },
  connDot: { width: 7, height: 7, borderRadius: 4 },
  pill: { backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  pillActive: { backgroundColor: "#0ea5e9", borderColor: "rgba(125,211,252,0.5)" },
  pillText: { color: "#cdd7e8", fontSize: 13, fontWeight: "600" },
  pillTextActive: { color: "#fff" },
  // Amber is reserved for Pro — the only non-sky accent in the app, so the
  // upgrade affordance never reads as just another control.
  sendArea: { marginBottom: 16 },
  sendRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  sendInput: { flex: 1, backgroundColor: "#16233a", color: "#e8eef9", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)" },
  sendBtn: { backgroundColor: "#0ea5e9", borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11, minWidth: 92, alignItems: "center" },
  cancelBtn: { backgroundColor: "#e11d48" },
  saveSnipBtn: { backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 12, paddingHorizontal: 13, justifyContent: "center", alignItems: "center" },
  saveSnipText: { color: "#e8eef9", fontSize: 15, fontWeight: "700" },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { color: "#fff", fontWeight: "700" },
  delayRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  delayLabel: { color: "#8a99b2", fontSize: 13 },
  delayInput: { backgroundColor: "#16233a", color: "#e8eef9", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 14, minWidth: 44, textAlign: "center" },
  delayChip: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  delayChipActive: { backgroundColor: "#0ea5e9" },
  delayChipText: { color: "#cdd7e8", fontSize: 13, fontWeight: "600" },
  delayChipTextActive: { color: "#fff" },
  gridScroll: { paddingBottom: 24 },
  profileRow: { marginBottom: 16 },
  profileRowContent: { gap: 8, paddingRight: 8 },
  profilePill: { maxWidth: 180, backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  profilePillActive: { backgroundColor: "#0ea5e9", borderColor: "rgba(125,211,252,0.5)" },
  profilePillText: { color: "#cdd7e8", fontSize: 13, fontWeight: "600" },
  profilePillTextActive: { color: "#fff" },
  profileAddPill: { borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.25)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  profileAddText: { color: "#8a99b2", fontSize: 13, fontWeight: "600" },
  fgRow: { marginTop: -8, marginBottom: 12, paddingHorizontal: 2 },
  fgText: { color: "#6b7a94", fontSize: 12 },
  editFooter: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 18 },
  colsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  tileWrap: { ...shadow(2) },
  tileFill: { width: "100%", height: "100%" },
  tile: { width: "100%", height: "100%", borderRadius: 20, alignItems: "center", justifyContent: "center", gap: 6, padding: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", overflow: "hidden" },
  tileSheen: { position: "absolute", top: 0, left: 0, right: 0, height: "46%", backgroundColor: "rgba(255,255,255,0.08)" },
  tileIcon: { fontSize: 34 },
  tileIconText: { fontSize: 20, fontWeight: "800", letterSpacing: 0.5 },
  tileImage: { width: 40, height: 40, borderRadius: 8 },
  tileLabel: { color: "#fff", fontSize: 13, fontWeight: "700", textAlign: "center" },
  tileFrontmost: { borderWidth: 2, borderColor: "rgba(125,211,252,0.7)" },
  tileCellDragging: { zIndex: 20, elevation: 12, opacity: 0.95, shadowOpacity: 0.5, shadowRadius: 14 },
  runDot: { position: "absolute", top: 7, left: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: "#34d399", zIndex: 2 },
  runDotFront: { backgroundColor: "#7dd3fc" },
  pageRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 4, marginBottom: 2 },
  pageArrow: { width: 30, height: 30, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" },
  pageArrowOff: { opacity: 0.3 },
  pageArrowText: { color: "#cdd7e8", fontSize: 18, lineHeight: 20 },
  pageDots: { flexDirection: "row", alignItems: "center", gap: 6 },
  pageDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.25)" },
  pageDotActive: { width: 18, backgroundColor: "#38bdf8" },
  pageAdd: { marginLeft: 4, width: 20, height: 20, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  pageAddText: { color: "#8a99b2", fontSize: 12 },
  badge: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: "#e11d48",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#070b14",
  },
  badgeText: { color: "#fff", fontSize: 13, fontWeight: "700", lineHeight: 16 },
  addTile: {
    width: "100%",
    height: "100%",
    borderRadius: 20,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  addPlus: { color: "#8a99b2", fontSize: 30 },
  addLabel: { color: "#8a99b2", fontSize: 12, fontWeight: "600" },
  resetButton: { alignItems: "center", paddingVertical: 14 },
  resetText: { color: "#6b7a94", fontSize: 13 },
  grantButton: { backgroundColor: "#0ea5e9", paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  grantText: { color: "#fff", fontWeight: "700" },
  scanOverlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  reticle: { width: 220, height: 220, borderRadius: 24, borderWidth: 3, borderColor: "rgba(255,255,255,0.9)" },
  scanHint: { color: "#fff", textAlign: "center", marginTop: 24, fontSize: 15 },
  scanError: { color: "#fca5a5", textAlign: "center", marginTop: 12, fontWeight: "600" },
  linkText: { color: "#7dd3fc", fontWeight: "600", marginTop: 10 },
  linkTextStrong: { color: "#e0f2fe", fontWeight: "700", marginTop: 10 },
  // Pinned to the bottom of the camera overlay so the reticle stays centred.
  scanLinks: { position: "absolute", bottom: 48, flexDirection: "row", alignItems: "center", gap: 20 },
  // Top-left escape hatch out of the camera. Absolute so it doesn't shift the
  // reticle; `top` clears the status bar / Dynamic Island. Tinted because it
  // sits over a live camera feed and must stay legible on any background.
  scanBack: {
    position: "absolute",
    top: 56,
    left: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(7,11,20,0.78)",
  },
  scanBackText: { color: "#e0f2fe", fontWeight: "700", fontSize: 15 },
  // Demo entry on the pair screen — deliberately a real button, not a link: a
  // reviewer with no host must be able to see the product, not just a scanner.
  demoButton: { marginTop: 12, borderWidth: 1, borderColor: "rgba(56,189,248,0.45)", borderRadius: 12, paddingHorizontal: 22, paddingVertical: 13 },
  demoButtonText: { color: "#7dd3fc", fontWeight: "700", fontSize: 15 },
  settingsLink: {
    color: "#38bdf8",
    fontSize: 13,
    textAlign: "center",
    marginTop: 12,
    paddingHorizontal: 24,
  },
  demoNote: { color: "#6b7a94", fontSize: 12, marginTop: 8, textAlign: "center", paddingHorizontal: 24 },
  demoBanner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, backgroundColor: "rgba(251,191,36,0.12)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12, borderWidth: 1, borderColor: "rgba(251,191,36,0.3)" },
  demoBannerText: { flexShrink: 1, color: "#fbbf24", fontSize: 11.5, fontWeight: "600", lineHeight: 16 },
  demoBannerLink: { color: "#fde68a", fontSize: 11.5, fontWeight: "800" },
  nowPlaying: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(56,189,248,0.08)", borderWidth: 1, borderColor: "rgba(56,189,248,0.25)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12 },
  nowPlayingIcon: { color: "#7dd3fc", fontSize: 14 },
  nowPlayingText: { flex: 1, color: "#cdd7e8", fontSize: 12, fontWeight: "600" },
  nowPlayingApp: { color: "#5d6c86", fontSize: 10, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  tileCaption: { color: "rgba(255,255,255,0.85)", fontSize: 10.5, fontWeight: "700", marginTop: -2 },
  manualInput: {
    width: "100%",
    minHeight: 120,
    maxHeight: 220,
    backgroundColor: "#16233a",
    color: "#e8eef9",
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    textAlignVertical: "top",
  },
  manualButtons: { flexDirection: "row", gap: 10, marginTop: 4, width: "100%" },
  manualBtn: { flex: 1, alignItems: "center", paddingVertical: 12 },
});
