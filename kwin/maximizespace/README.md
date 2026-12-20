# maximizespace

KWin 6 script (Plasma 6, tested 6.8 Wayland): macOS-Spaces-like maximize.

- Window fully maximized -> new virtual desktop directly right of its desktop, window moves there, view follows (only if you were on the origin desktop). Desktop is named after the window caption.
- Un-maximize or minimize -> window goes to the first desktop, view follows, empty own desktop removed.
- Restoring a minimized window that is still maximized -> gets its own desktop again.
- Close while maximized -> own desktop removed, view goes back to origin.
- On load (login): only the permanent desktops `Desktop`, `cY` and `Gaming` are kept, missing ones are created. **Every other desktop is removed**; its windows go to the first desktop, except a maximized one, which keeps it as its own desktop. Change the names via `PERMANENT` in `contents/code/main.js` before installing.
- Dialogs (transients) move with their parent.
- Window moved off its own desktop manually -> script stops managing it.

Not handled: F11 fullscreen (only maximize), per-monitor spaces (KDE desktops are global), split view, windows already maximized on a permanent desktop when the script loads, windows on all desktops.

## Install

    kpackagetool6 --type=KWin/Script -i .      # update: -u .
    kwriteconfig6 --file kwinrc --group Plugins --key maximizespaceEnabled true
    qdbus6 org.kde.KWin /KWin reconfigure

Or enable in System Settings -> Window Management -> KWin Scripts.

After an update, unload the old version first, otherwise KWin keeps running it:

    qdbus6 org.kde.KWin /Scripting org.kde.kwin.Scripting.unloadScript maximizespace
    qdbus6 org.kde.KWin /KWin reconfigure

## Debug

Set `DEBUG = true` in `contents/code/main.js`, update the package, then
`journalctl --user -f | grep maximizespace:`.
