#!/bin/sh
# Install `g432` and enable the user service that runs it after resume and replug.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
command -v headsetcontrol >/dev/null || echo "missing: headsetcontrol (Arch: pacman -S headsetcontrol)" >&2
mkdir -p "$HOME/.local/bin" "$HOME/.config/systemd/user"
ln -sfn "$here/g432" "$HOME/.local/bin/g432"
ln -sfn "$here/g432-watch.service" "$HOME/.config/systemd/user/g432-watch.service"
systemctl --user daemon-reload
systemctl --user enable --now g432-watch.service
systemctl --user restart g432-watch.service
