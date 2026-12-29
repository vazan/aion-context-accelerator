[Version française](Installer)

# Install

You need Node 22.17 or later, pnpm, and Claude Code (hooks were observed with 2.1.358 on Windows). Tested on Windows x64 and Linux x64; macOS and ARM64 are not tested. The install commands below were not re-run while writing this page.

## 1. Get and build

```sh
git clone https://github.com/vazan/aion-context-accelerator.git
cd aion-context-accelerator
pnpm install --frozen-lockfile
pnpm run build
```

## 2a. Try it for one session

From the project you want to work in:

```sh
claude --plugin-dir "/path/to/aion-context-accelerator"
```

## 2b. Or install it

```sh
pnpm run bundle
claude plugin marketplace add "/path/to/aion-context-accelerator/release"
claude plugin install aion-context@aion
```

Keep the `release/` folder, and run `bundle` again after an update.

## 3. Check

```sh
node dist/aion.js doctor
```

Each line should start with `ok`.

## Uninstall

```sh
claude plugin uninstall aion-context@aion
claude plugin marketplace remove aion
```

To delete stored data too, remove the [data folder](Privacy-and-data).
