#!/bin/bash
# Install a published BDIH Launcher using only macOS built-in tools.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: bash mac-install.sh [stable|beta|staging|nightly] [options]

  --channel CHANNEL  Select a release channel (default: stable).
  --format dmg|zip   Installer format (default: zip).
  --output-dir DIR   Download directory (default: ~/Downloads).
  --install-dir DIR  App installation directory (default: /Applications).
  --download-only    Download the installer without installing the app.
  -h, --help        Show this help.

By default, installs the app directly into /Applications, replacing an existing
copy. Quit the app first. Requests sudo only if the destination needs it.
Requires an Apple Silicon Mac.
EOF
}
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }
channel=stable
format=zip
output_dir="$HOME/Downloads"
download_only=false
install_dir=/Applications
while [ "$#" -gt 0 ]; do
  case "$1" in
    stable|beta|staging|nightly) channel="$1"; shift ;;
    --channel|--format|--output-dir|--install-dir)
      [ "$#" -ge 2 ] && [ -n "$2" ] || fail "$1 requires a value."
      case "$1" in
        --channel) channel="$2" ;;
        --format) format="$2" ;;
        --output-dir) output_dir="$2" ;;
        --install-dir) install_dir="$2" ;;
      esac
      shift 2 ;;
    --download-only) download_only=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) fail "Unknown argument: $1 (see --help)." ;;
  esac
done
case "$channel" in
  stable|beta) repo=Bob-Ddong-Iri-Hoyo/BDIH-Launcher ;;
  staging) repo=Bob-Ddong-Iri-Hoyo/BDIH-Launcher-TestProduction ;;
  nightly) repo=Bob-Ddong-Iri-Hoyo/BDIH-Launcher-nightly ;;
  *) fail "Unknown channel: $channel" ;;
esac
case "$format" in dmg|zip) ;; *) fail "Format must be dmg or zip." ;; esac
[ "$(uname -s)" = Darwin ] || fail 'This script requires macOS.'
if [ "$(uname -m)" != arm64 ] && [ "$(sysctl -in hw.optional.arm64 2>/dev/null || true)" != 1 ]; then
  fail 'BDIH Launcher requires Apple Silicon (arm64).'
fi

temp_dir=$(mktemp -d "${TMPDIR:-/tmp}/bdih-install.XXXXXXXX")
partial=''
mount_point=''
cleanup() {
  [ -z "$partial" ] || rm -f "$partial"
  if [ -n "$mount_point" ]; then
    hdiutil detach "$mount_point" -quiet || true
  fi
  rm -rf "$temp_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
curl_args=(--fail --location --silent --show-error --retry 3 --connect-timeout 20 --proto '=https' --proto-redir '=https')
printf 'Looking up %s releases...\n' "$channel"
# Read every page: prereleases can otherwise hide an older Stable/Beta release.
page=1
while :; do
  json="$temp_dir/page-$page.json"
  curl "${curl_args[@]}" --max-time 120 -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/$repo/releases?per_page=100&page=$page" -o "$json" \
    || fail 'Could not fetch releases. Check your connection or GitHub API rate limit.'
  count=$(osascript -l JavaScript - "$json" <<'JXA'
ObjC.import('Foundation');
function run(args) {
  var data = JSON.parse(ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(args[0], $.NSUTF8StringEncoding, null)));
  if (!Array.isArray(data)) throw new Error('Expected a release list');
  return data.length;
}
JXA
  )
  [ "$count" -eq 100 ] || break
  page=$((page + 1))
done

osascript -l JavaScript - "$channel" "$format" "$repo" "$temp_dir"/page-*.json > "$temp_dir/selected" <<'JXA'
ObjC.import('Foundation');
function run(args) {
  var channel = args[0], format = args[1], repo = args[2], releases = [];
  args.slice(3).forEach(function (file) {
    releases = releases.concat(JSON.parse(ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(file, $.NSUTF8StringEncoding, null))));
  });
  releases = releases.filter(function (r) {
    if (r.draft || !r.published_at) return false;
    if (channel === 'stable') return !r.prerelease && /^v?\d+\.\d+\.\d+(?:\+[\w.-]+)?$/.test(r.tag_name);
    if (channel === 'beta') return r.prerelease && /^v?\d+\.\d+\.\d+-beta\.\d+(?:\+[\w.-]+)?$/.test(r.tag_name);
    if (channel === 'nightly') return r.prerelease && /^v?\d+\.\d+\.\d+-nightly\./.test(r.tag_name);
    return true;
  });
  releases.sort(function (a, b) {
    if (channel === 'stable' || channel === 'beta') {
      var av = a.tag_name.split('+')[0].match(/\d+/g).map(Number);
      var bv = b.tag_name.split('+')[0].match(/\d+/g).map(Number);
      for (var i = 0; i < av.length; i++) if (av[i] !== bv[i]) return bv[i] - av[i];
    }
    return Date.parse(b.published_at) - Date.parse(a.published_at);
  });
  if (!releases.length) throw new Error('No published ' + channel + ' release is available.');
  var release = releases[0];
  var assets = (release.assets || []).filter(function (a) {
    return new RegExp('\\.' + format + '$', 'i').test(a.name) && !/(?:x64|x86_64|intel)/i.test(a.name);
  });
  if (assets.length !== 1) throw new Error('Expected one Apple Silicon ' + format + ' installer in ' + release.tag_name + ', found ' + assets.length);
  var asset = assets[0];
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(asset.name)) throw new Error('Unsafe installer filename');
  if (asset.browser_download_url.indexOf('https://github.com/' + repo + '/releases/download/') !== 0 || /[\r\n]/.test(asset.browser_download_url)) throw new Error('Unexpected asset URL');
  var digest = asset.digest || '';
  if (digest && !/^sha256:[a-f0-9]{64}$/i.test(digest)) throw new Error('Unsupported asset digest');
  return [asset.name, asset.browser_download_url, digest].join('\n');
}
JXA

filename=$(sed -n '1p' "$temp_dir/selected")
url=$(sed -n '2p' "$temp_dir/selected")
digest=$(sed -n '3p' "$temp_dir/selected")
if [ "$download_only" = false ]; then
  output_dir="$temp_dir/download"
fi
mkdir -p "$output_dir"
output_dir=$(cd "$output_dir" && pwd)
destination="$output_dir/$filename"
[ ! -e "$destination" ] && [ ! -L "$destination" ] || fail "File already exists: $destination. Choose another --output-dir or move the existing file."
partial=$(mktemp "$output_dir/.bdih-download.XXXXXXXX")
printf 'Downloading %s...\n' "$filename"
curl "${curl_args[@]}" "$url" -o "$partial" || fail 'Installer download failed.'
if [ -n "$digest" ]; then
  actual=$(shasum -a 256 "$partial")
  [ "${actual%% *}" = "${digest#sha256:}" ] || fail 'Installer SHA-256 verification failed.'
  printf 'SHA-256 verified.\n'
else
  printf 'This release does not provide a GitHub SHA-256 digest.\n'
fi
# No-clobber even if another process creates the destination during download.
ln "$partial" "$destination" || fail "Could not save installer: $destination"
rm -f "$partial"
partial=''
printf 'Downloaded: %s\n' "$destination"
if [ "$download_only" = true ]; then
  exit 0
fi

extract_dir="$temp_dir/extracted"
mkdir -p "$extract_dir"
if [ "$format" = dmg ]; then
  mount_point="$temp_dir/mounted"
  mkdir -p "$mount_point"
  hdiutil attach "$destination" -readonly -nobrowse -mountpoint "$mount_point" -quiet
  extract_dir="$mount_point"
else
  ditto -x -k "$destination" "$extract_dir"
fi
case "$channel" in
  staging) app_name='BDIH Launcher Staging.app' ;;
  nightly) app_name='BDIH Launcher Nightly.app' ;;
  *) app_name='BDIH Launcher.app' ;;
esac
source_app="$extract_dir/$app_name"
[ -d "$source_app/Contents/MacOS" ] && [ -f "$source_app/Contents/Info.plist" ] \
  || fail "Installer does not contain the expected app: $app_name"
[ ! -L "$source_app" ] || fail 'The app bundle must not be a symbolic link.'
if pgrep -f "/$app_name/Contents/MacOS/" >/dev/null; then
  fail "Quit $app_name before installing."
fi

# Stage on the destination volume before replacing the previous installation.
# Keep the old app until the replacement succeeds, and restore it on failure.
cat > "$temp_dir/install.sh" <<'INSTALL'
#!/bin/bash
set -euo pipefail
source_app=$1
install_dir=$2
app_name=$3
mkdir -p "$install_dir"
install_dir=$(cd "$install_dir" && pwd)
target="$install_dir/$app_name"
[ ! -L "$target" ] || { echo "Refusing to replace a symlink: $target" >&2; exit 1; }
stage=$(mktemp -d "$install_dir/.bdih-install.XXXXXXXX")
restore=false
cleanup_install() {
  if [ "$restore" = true ]; then
    if ! mv "$stage/previous.app" "$target"; then
      echo "Restore failed; previous app preserved at $stage/previous.app" >&2
      return
    fi
  fi
  rm -rf "$stage"
}
trap cleanup_install EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ditto "$source_app" "$stage/$app_name"
if [ -e "$target" ]; then
  mv "$target" "$stage/previous.app"
  restore=true
fi
mv "$stage/$app_name" "$target"
restore=false
printf 'Installed: %s\n' "$target"
INSTALL

# Existing protected app bundles may require elevation even when the parent is writable.
if [ -d "$install_dir" ] && [ -w "$install_dir" ] && \
   { [ ! -e "$install_dir/$app_name" ] || [ -w "$install_dir/$app_name" ]; }; then
  bash "$temp_dir/install.sh" "$source_app" "$install_dir" "$app_name"
else
  printf 'Administrator permission is needed to install into %s.\n' "$install_dir"
  sudo /bin/bash "$temp_dir/install.sh" "$source_app" "$install_dir" "$app_name"
fi
