# Installing with mac-install.sh

This guide covers installation using only the `mac-install.sh` script at the repository root.

## Requirements

- An Apple Silicon Mac and an internet connection.
- No separate installation of Node.js, Python, or Homebrew is required. The script uses built-in macOS tools.
- Quit any existing instance of the app before installing.

Run the following commands in Terminal from the repository root, where `mac-install.sh` is located.

## Default installation

```bash
bash mac-install.sh
```

The default channel is **Stable**, and the default installation directory is **`/Applications`**.
The script downloads the latest published release as a ZIP into a temporary directory, extracts it, and installs the app directly.
There is no need to drag the app in Finder. Temporary downloads are removed when installation finishes.

The script requests an administrator password through `sudo` only when required by the permissions of the installation directory or existing app.
The message `Installed: /Applications/BDIH Launcher.app` confirms that installation is complete.
The app does not launch automatically; open it from Applications.

## Choosing a channel

Run one of the following commands for your preferred channel:

```bash
bash mac-install.sh stable
bash mac-install.sh beta
bash mac-install.sh staging
bash mac-install.sh nightly
```

| Channel | Release repository | Installed app |
| --- | --- | --- |
| Stable | `Bob-Ddong-Iri-Hoyo/BDIH-Launcher` | `BDIH Launcher.app` |
| Beta | `Bob-Ddong-Iri-Hoyo/BDIH-Launcher` | `BDIH Launcher.app` |
| Staging | `Bob-Ddong-Iri-Hoyo/BDIH-Launcher-TestProduction` | `BDIH Launcher Staging.app` |
| Nightly | `Bob-Ddong-Iri-Hoyo/BDIH-Launcher-nightly` | `BDIH Launcher Nightly.app` |

Stable and Beta use the same app name, so installing either into the same directory replaces the other.
Staging and Nightly use separate app names.
Staging selects the latest published candidate from TestProduction.

You can also specify the channel with `--channel`:

```bash
bash mac-install.sh --channel beta
```

## Replacing an existing app

If an app with the same name already exists in the installation directory, the script replaces it.
It finishes copying the new app before moving the existing app aside and installing the replacement.
If replacement fails, it attempts to restore the previous app. If restoration also fails, an error message identifies the directory containing the previous app.

Installation stops if the app is running. Quit the app and run the command again.

## Changing the installation directory

Use `--install-dir` to choose where the app is installed.
Quote paths that contain spaces.

```bash
bash mac-install.sh beta --install-dir "$HOME/Applications"
```

## Downloading without installing

Use `--download-only` to save the installer without installing the app.
The default download directory is `~/Downloads`, and the default format is ZIP.

```bash
bash mac-install.sh stable --download-only
```

Add `--output-dir` to choose a different download directory.
This option applies only to download-only mode; it does not change the app installation directory.

```bash
bash mac-install.sh beta --download-only --output-dir "$HOME/Downloads/BDIH"
```

If a file with the same name already exists, the script stops without overwriting it.
Move the existing file or choose another download directory before trying again.

## Using a DMG

Use `--format dmg` to install from a DMG instead of a ZIP.
The script mounts the DMG, installs the app directly, and unmounts the image afterward.

```bash
bash mac-install.sh stable --format dmg
```

To download the DMG without installing:

```bash
bash mac-install.sh stable --format dmg --download-only
```

## Options

| Option | Description | Default |
| --- | --- | --- |
| `--channel CHANNEL` | Choose `stable`, `beta`, `staging`, or `nightly` | `stable` |
| `--format zip\|dmg` | Installer format to download | `zip` |
| `--install-dir DIR` | App installation directory | `/Applications` |
| `--download-only` | Download the installer without installing | Disabled |
| `--output-dir DIR` | Destination directory in download-only mode | `~/Downloads` |
| `-h`, `--help` | Show help | — |

## Download errors

Installation stops if the selected channel has no published release or no installer in the requested format.
If the GitHub API request fails, check your internet connection and GitHub API rate limits before trying again.

When GitHub provides a SHA-256 digest for the asset, the script verifies the downloaded file against it.
A mismatch stops installation. If no digest is available, the script prints a notice and continues.
