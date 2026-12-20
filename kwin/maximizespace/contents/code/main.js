// Maximize to Own Desktop: macOS-Spaces-like behaviour for KWin 6.
//
// Window becomes fully maximized  -> new desktop right of its current one, window moves there, view follows.
// Window un-maximized / minimized  -> window goes to the first desktop, own desktop is removed if empty.
// Window closed                    -> own desktop is removed, view returns to the origin desktop.
//
// On load: only the PERMANENT desktops are kept, leftovers of a previous session are removed.
//
// Debug: journalctl --user -f | grep maximizespace:

const DEBUG = false;
// Always present, matched by name. Every other desktop is removed when the script loads.
const PERMANENT = ["Desktop", "cY", "Gaming"];
const MAXIMIZE_FULL = 3; // KWin::MaximizeMode::MaximizeFull

// key(window) -> { window, originId, ownId }
const tracked = new Map();
// >0 while the script itself moves windows, so desktopsChanged handlers ignore it
let busy = 0;

function log(msg) {
    if (DEBUG) {
        console.info("maximizespace: " + msg);
    }
}

function key(w) {
    return String(w.internalId);
}

function desktopById(id) {
    return workspace.desktops.find(d => d.id === id) || null;
}

function desktopIndex(id) {
    return workspace.desktops.findIndex(d => d.id === id);
}

function eligible(w) {
    return w.normalWindow && !w.transient && !w.fullScreen && !w.minimized
        && w.desktops.length === 1;
}

// Window plus its transient children (dialogs), which must follow it.
function withTransients(w) {
    return [w].concat(workspace.windowList().filter(x => x.transientFor === w));
}

function moveTo(w, desktop) {
    busy++;
    try {
        for (const x of withTransients(w)) {
            x.desktops = [desktop];
        }
    } finally {
        busy--;
    }
}

function isEmpty(desktop, except) {
    return !workspace.windowList().some(x => x !== except && x.desktops.some(d => d.id === desktop.id));
}

// Remove `ownId` if nothing else lives there. `fallback` is where the view goes if we are standing on it.
function dropDesktop(ownId, except, fallbackId) {
    const own = desktopById(ownId);
    if (!own || !isEmpty(own, except)) {
        return;
    }
    if (workspace.currentDesktop.id === ownId) {
        const idx = desktopIndex(ownId);
        const target = desktopById(fallbackId) || workspace.desktops[Math.max(0, idx - 1)];
        if (target && target.id !== ownId) {
            workspace.currentDesktop = target;
        }
    }
    workspace.removeDesktop(own);
}

function enter(w) {
    if (!eligible(w)) {
        return;
    }
    const origin = w.desktops[0];
    const known = new Set(workspace.desktops.map(d => d.id));
    workspace.createDesktop(desktopIndex(origin.id) + 1, String(w.caption).slice(0, 40));
    const own = workspace.desktops.find(d => !known.has(d.id));
    if (!own) {
        log("could not create desktop (limit reached?)");
        return;
    }
    const follow = workspace.currentDesktop.id === origin.id;
    tracked.set(key(w), { window: w, originId: origin.id, ownId: own.id });
    moveTo(w, own);
    if (follow) {
        workspace.currentDesktop = own;
        workspace.activeWindow = w;
    }
    log("enter " + w.caption + " -> " + own.id);
}

function leave(w) {
    const entry = tracked.get(key(w));
    if (!entry) {
        return;
    }
    tracked.delete(key(w));
    const own = desktopById(entry.ownId);
    if (!own) {
        return; // desktop already gone, KWin relocated the window
    }
    const target = workspace.desktops[0];
    const onOwn = workspace.currentDesktop.id === entry.ownId;
    if (w.desktops.length === 1 && w.desktops[0].id === entry.ownId) {
        moveTo(w, target);
    }
    if (onOwn) {
        workspace.currentDesktop = target;
        if (!w.minimized) { // activating would un-minimize it again
            workspace.activeWindow = w;
        }
    }
    dropDesktop(entry.ownId, w, target.id);
    log("leave " + w.caption);
}

function sync(w) {
    if (w.move || w.resize) {
        return; // re-evaluated on interactiveMoveResizeFinished
    }
    const full = w.maximizeMode === MAXIMIZE_FULL && !w.minimized;
    const isTracked = tracked.has(key(w));
    if (full && !isTracked) {
        enter(w);
    } else if (!full && isTracked) {
        leave(w);
    }
}

// Window closed while owning a desktop.
function forget(k) {
    const entry = tracked.get(k);
    if (!entry) {
        return;
    }
    tracked.delete(k);
    dropDesktop(entry.ownId, entry.window, entry.originId);
}

// User sent the window elsewhere (or the desktop got removed): stop managing it.
function onDesktopsChanged(w) {
    if (busy > 0) {
        return;
    }
    const entry = tracked.get(key(w));
    if (!entry) {
        return;
    }
    if (w.desktops.length === 1 && w.desktops[0].id === entry.ownId) {
        return;
    }
    tracked.delete(key(w));
    dropDesktop(entry.ownId, w, entry.originId);
}

function attach(w) {
    if (!w.normalWindow) {
        return;
    }
    w.maximizedChanged.connect(() => sync(w));
    w.minimizedChanged.connect(() => sync(w));
    w.interactiveMoveResizeFinished.connect(() => sync(w));
    w.desktopsChanged.connect(() => onDesktopsChanged(w));
}

// Create missing permanent desktops and remove all others. A maximized window on a leftover
// desktop keeps it as its own desktop; any other window there goes to the first desktop.
function cleanup() {
    const keep = new Set();
    let position = 0; // new ones go right after the previous permanent desktop
    for (const name of PERMANENT) {
        if (!workspace.desktops.some(d => d.name === name)) {
            workspace.createDesktop(position, name);
        }
        const desktop = workspace.desktops.find(d => d.name === name);
        if (desktop) {
            keep.add(desktop.id);
            position = desktopIndex(desktop.id) + 1;
        }
    }
    const first = workspace.desktops.find(d => d.name === PERMANENT[0]);
    if (!first) {
        return; // desktop limit reached, better remove nothing
    }
    for (const d of workspace.desktops.filter(x => !keep.has(x.id))) {
        const windows = workspace.windowList().filter(w => w.desktops.some(x => x.id === d.id));
        const owner = windows.find(w => eligible(w) && w.maximizeMode === MAXIMIZE_FULL);
        for (const w of windows) {
            if (owner && (w === owner || w.transientFor === owner)) {
                continue;
            }
            const rest = w.desktops.filter(x => x.id !== d.id);
            w.desktops = rest.length > 0 ? rest : [first];
        }
        if (owner) {
            tracked.set(key(owner), { window: owner, originId: first.id, ownId: d.id });
        } else {
            workspace.removeDesktop(d);
        }
        log((owner ? "adopt " : "remove ") + d.name);
    }
}

cleanup();
workspace.windowAdded.connect(attach);
workspace.windowRemoved.connect(w => forget(key(w)));
workspace.windowList().forEach(attach);
