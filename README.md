# AHK Shelf

One clean Windows app to hold, run and manage your [AutoHotkey](https://www.autohotkey.com) scripts.

![AHK Shelf with four example scripts](docs/screenshot.png)

## What it does

- Shows every script as a card. Flip the switch to start or stop it.
- Edits scripts in a built-in code editor with AutoHotkey colors.
- Works with AutoHotkey **v1 and v2**, and works out which one a script needs.
- Upgrades v1 scripts to v2. You see the changes first, and the old version is backed up.
- Starts the scripts you choose when the app opens, and can open with Windows.
- Lives in the system tray, and tells you when there's an update.

## Install

1. Install [AutoHotkey](https://www.autohotkey.com). Get v2, and also v1.1 if you have older scripts.
2. Download `AHK-Shelf-Setup-<version>.exe` from the [newest release](https://github.com/vegicoon/ahkShelf/releases/latest) and open it.
3. The installer isn't signed, so Windows may say it "protected your PC". Click **More info**, then **Run anyway**.

Your scripts are normal `.ahk` files in the app's `scripts` folder. **Open scripts folder** in the app takes you there.

## Build it yourself

You need Windows and Node.js 20.19+ or 22.12+.

```powershell
npm install
npm run dev        # run the app while you work on it
npm test           # run the tests
npm run package    # make the installer in dist\
```

How the app works inside is described in [PROJECT_GUIDE.md](PROJECT_GUIDE.md).

## License

[MIT](LICENSE). The v1 to v2 upgrade uses [AHK-v2-script-converter](https://github.com/mmikeww/AHK-v2-script-converter) (Unlicense, public domain).
