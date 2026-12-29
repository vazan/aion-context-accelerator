[English version](Install)

# Installer

Il faut Node 22.17 ou plus récent, pnpm et Claude Code (hooks observés avec la 2.1.358 sous Windows). Testé sous Windows x64 et Linux x64 ; macOS et ARM64 non testés. Les commandes d'installation ci-dessous n'ont pas été rejouées pendant la rédaction de cette page.

## 1. Récupérer et construire

```sh
git clone https://github.com/vazan/aion-context-accelerator.git
cd aion-context-accelerator
pnpm install --frozen-lockfile
pnpm run build
```

## 2a. Essayer pour une session

Depuis le projet sur lequel vous travaillez :

```sh
claude --plugin-dir "/chemin/vers/aion-context-accelerator"
```

## 2b. Ou installer

```sh
pnpm run bundle
claude plugin marketplace add "/chemin/vers/aion-context-accelerator/release"
claude plugin install aion-context@aion
```

Conservez le dossier `release/` et relancez `bundle` après une mise à jour.

## 3. Vérifier

```sh
node dist/aion.js doctor
```

Chaque ligne doit commencer par `ok`.

## Désinstaller

```sh
claude plugin uninstall aion-context@aion
claude plugin marketplace remove aion
```

Pour effacer aussi les données, supprimez le [dossier de données](Confidentialite-et-donnees).
