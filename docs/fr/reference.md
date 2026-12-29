# Référence

[English](../reference.md)

## `aion`

| Commande | Effet | Code de sortie |
|---|---|---|
| `aion stats` | totaux JSON de tous les projets, dossier de données et états : compressés, rappelés, épinglés, expirés | 0 |
| `aion recall <handle>` | écrit l'original ; projet = dossier courant | 0, ou 1 si absent ou expiré |
| `aion pin\|unpin <handle>` | protège un original de l'expiration et de la limite de taille, ou arrête | 0 ou 1 |
| `aion audit` | 50 dernières actions : heure, action, handle, tailles | 0 |
| `aion purge` | efface les originaux expirés | 0 |
| `aion purge --all` | efface tous les originaux et le registre | 0 |
| `aion run "<commande>"` | exécute et raccourcit la sortie d'une commande prise en charge ([aion.ts](../../src/aion.ts)) | celui de la commande |
| `aion gateway [--port N] [--pass-through]` | proxy jusqu'à Ctrl+C | 0 |
| `aion replay [--since jours] [--exclude nom] [--dir chemin]` | JSON : résultats, raccourcis, caractères avant et après | 0, 1 si dossier absent |
| `aion doctor` | vérifie Node, les fichiers construits, le stockage et les fichiers de réglages ([aion.ts](../../src/aion.ts)) | 0 ou 1 |
| `aion route [--since jours] [--exclude nom] [--dir chemin]` | JSON : coût enregistré et recalculé par type d'agent selon `subagentModels` | 0, 1 si dossier absent |
| `aion config` | JSON : réglages en vigueur dans ce dossier, et fichiers non compris | 0 |
| `aion filter -- "<commande>"` | lit une sortie sur l'entrée standard et l'écrit, raccourcie si prise en charge ; utilisée par le hook d'enveloppe | 0 |
| `aion`, `aion --help` | aide | 0 |
| commande ou option inconnue, argument manquant | aide sur stderr | 2 |

## `aion-report`

Options : voir le [guide](guide-utilisateur.md#le-rapport-dutilisation). Sortie 0 si tout va bien, 1 si le dossier de transcriptions n'existe pas, 2 pour une option ou un `--since` invalide.

### Champs de `--json`

| Champ | Contenu |
|---|---|
| `pricesAsOf` | date de la table des prix |
| `files`, `unreadableFiles`, `badLines` | santé des données lues |
| `firstRequest`, `lastRequest`, `claudeCodeVersions` | période et versions couvertes |
| `sessions`, `subagentRuns`, `requests`, `unpricedRequests` | compteurs |
| `models` | requêtes par famille de modèle |
| `tokens`, `costUsd` | `input`, `write5m`, `write1h`, `read`, `output` (`costUsd` a aussi `total`) |
| `context` | jetons par requête : `p50`, `p90`, `max` |
| `startingContext` | contexte médian à la première requête, `main` et `subagent` |
| `byContextSize`, `byKind` | nombre de requêtes et coût |
| `cacheRewrites` | réécritures par type de session et motif ; coût de l'écriture seule |
| `toolResults` | par catégorie : `count`, `characters`, `failed` |

Un identifiant de message n'est compté qu'une fois ; les usages entièrement nuls sont ignorés ; une transcription sous un dossier `subagents` est un sous-agent. Une **réécriture de cache** est une requête, après la première, avec plus de 50 000 jetons de contexte dont plus de la moitié est écrite en cache.

## Serveur MCP `aion`

Déclaré dans [plugin.json](../../.claude-plugin/plugin.json). JSON-RPC sur stdio. Le projet vient de `AION_PROJECT_DIR`, sinon `CLAUDE_PROJECT_DIR`, sinon du dossier courant ; les arguments des outils ne peuvent pas le changer.

### `aion_recall` ([mcp.ts](../../src/plugin/mcp.ts))

| Argument | Type | Sens |
|---|---|---|
| `handle` | texte, obligatoire | repris de la ligne `[aion: …]` |
| `from_line`, `to_line` | entier ≥ 1 | plage de lignes, bornes incluses |
| `contains` | texte | seulement les lignes contenant ce texte, casse respectée |
| `from_char` | entier ≥ 0 | texte brut à partir de cette position, pour les très longues lignes ; prime sur les autres |

Renvoie des lignes `N: texte`, au plus 20 000 caractères, avec le `from_line` pour continuer. Pour une ligne plus longue, il indique le `from_char` à utiliser.

### `aion_search`

`query` (texte, obligatoire) : texte à chercher, casse respectée, dans les originaux de ce projet. Renvoie au plus 10 originaux, du plus récent au plus ancien, avec leur handle et au plus 5 lignes correspondantes.

### `aion_stats`

Sans argument. Renvoie `outputs`, `originalCharacters`, `shownCharacters` du projet courant.

## Hook

Déclaré dans [hooks.json](../../hooks/hooks.json), délai de 10 s.

| Événement | Outils | Action |
|---|---|---|
| `SessionStart` | tous | efface les originaux expirés |
| `PreToolUse` | `Agent`, `Task` | seulement avec `subagentModels` : ajoute `model` à un appel qui n'en a pas ; `fork` n'est pas modifié |
| `PreToolUse` | `Bash` | seulement avec `wrapFailedCommands` : réécrit une commande unique `test`, `build/lint` ou `package` en `set -o pipefail; <commande> 2>&1 \| node … filter -- '<commande>'`. Aucune décision de permission n'est renvoyée. Exclus : exécutions en arrière-plan, commandes commençant par `cd` |
| `PostToolUse` | `Bash`, `PowerShell`, `Grep` | stocke l'original, renvoie `updatedToolOutput` |

La forme du résultat est conservée : seul `stdout` ou `content` change. Entrée de plus de 5 000 000 caractères ignorée ([hook.ts](../../src/plugin/hook.ts)). Ignorés aussi : `persistedOutputPath`, `interrupted`, `isImage`, et les modes de `Grep` autres que `content` ([replace.ts](../../src/plugin/replace.ts)). Toute erreur laisse la sortie inchangée.

## Fichier de réglages

`aion.config.json` dans le dossier de données (utilisateur), puis à la racine du projet.

| Clé | Type | Défaut | Un fichier de projet peut |
|---|---|---|---|
| `enabled` | booléen | true | seulement désactiver |
| `retentionDays` | nombre > 0 | 7 | seulement réduire |
| `maxStoreMb` | nombre > 0 | 200 | seulement réduire (`AION_MAX_STORE_MB` l'emporte) |
| `skipCommands` | liste de débuts de commande | [] | seulement ajouter |
| `wrapFailedCommands` | booléen | false | seulement désactiver |
| `subagentModels` | motif de type d'agent → `haiku`, `sonnet`, `opus`, `fable` | {} | seulement désactiver avec `{}` |

Un JSON invalide, une clé inconnue ou une mauvaise valeur désactive le raccourcissement jusqu'à correction.

## Classement des commandes

Une seule commande simple est filtrée ([compress.ts](../../src/filters/compress.ts)). Sont tolérés un `cd <dossier> &&` initial et un `2>&1` final ; tout autre `; & | < >`, accent grave, retour à la ligne ou `$(` entraîne le rejet.

| Catégorie | Début de commande |
|---|---|
| `test` | `vitest`, `jest`, `pytest`, `playwright` (aussi avec `npx`) ; `npm`/`pnpm`/`yarn` `test` ou `run test` ; `go test`, `cargo test`, `dotnet test` ; `python… -m pytest` ou `unittest` ; `node … --test` |
| `build/lint` | `tsc`, `eslint` ; `cargo build`/`check`/`clippy`, `make`, `msbuild`, `gcc`, `g++`, `clang`, `rustc`, `dotnet build`, `cmake` ; `npm`/`pnpm`/`yarn` `build`, `lint`, `typecheck` |
| `package` | autre commande `npm`, `pnpm`, `yarn`, `pip` ; `… run <script>` n'est pas filtré |
| `json` | `gh`, `curl`, `kubectl`, `aws`, `az`, `docker inspect`, ou toute commande demandant du JSON |
| `search` | `rg`, `grep`, `find`, `ls`, `tree`, `Get-ChildItem`, `Select-String`, `dir` |
| `git` | `git`, sauf `diff` et `show` |

## Règles de filtrage

| Règle | Valeur |
|---|---|
| Entrée minimale | 2 000 caractères ; rien si un octet NUL est présent |
| Gain minimal | 20 % |
| Lignes gardées | à l'identique, dans l'ordre |
| Omissions | marquées `[aion: N line(s) omitted]` |
| Lignes de problème (hors `search`) | erreur, avertissement, échec, pile, etc. : gardées avec les 8 lignes suivantes, sauf bruit connu |
| Suites répétées (`test`, `package`, `build/lint`) | 6 lignes ou plus ne différant que par des nombres : première et dernière gardées |
| Recherche | 5 premières correspondances par fichier, au format `fichier:ligne:` ; les numéros de ligne omis sont listés à la fin |

La détection repose sur une liste fixe de motifs ([compress.ts](../../src/filters/compress.ts)) : une ligne importante qui n'en correspond à aucun peut être omise. L'omission est comptée et l'original rappelable.

## Passerelle

| Règle | Valeur |
|---|---|
| Écoute | 127.0.0.1 seulement ; chemin avec secret aléatoire à chaque démarrage ; en-tête `Host` vérifié ([server.ts](../../src/gateway/server.ts)) |
| Routes | `POST /v1/messages`, `POST /v1/messages/count_tokens`, `HEAD /api/hello` ; sinon 404 |
| Destination | `https://api.anthropic.com`, non configurable |
| Identifiants | `x-api-key` obligatoire ; transmis, jamais stockés ni journalisés |
| Réécriture | les `tool_result` du dernier message utilisateur, puis les mêmes octets à chaque requête suivante |
| Refus | réécriture antérieure non reproductible (400) ; registre illisible (500) ; corps de plus de 40 000 000 octets (413) |
| `--clear-old-tool-results` | ajoute `clear_tool_uses_20250919` avec au moins 20 000 jetons effacés et l'en-tête bêta, sauf si le client règle déjà cette option ([clearing.ts](../../src/gateway/clearing.ts)) |
| `--backend…` | prose de 8 000 à 200 000 caractères des outils listés ; jamais shell, recherche, lecture ou édition ; gardé si le résumé fait moins de 60 % ; délai 30 s ([backend.ts](../../src/gateway/backend.ts)) |

## Stockage

### Dossier de données

| Condition | Emplacement |
|---|---|
| `AION_DATA_DIR` défini | ce chemin |
| Windows | `%LOCALAPPDATA%\aion` |
| macOS | `~/Library/Application Support/aion` |
| autre | `$XDG_DATA_HOME/aion`, sinon `~/.local/share/aion` |

- `key` : 32 octets aléatoires
- `store.db` (SQLite, WAL) : tables `original`, `ledger` (30 jours) et `audit` (10 000 dernières actions, sans contenu)

`handle` = 32 premiers caractères hexadécimaux de HMAC-SHA-256(clé, texte). Projet = 32 premiers caractères de SHA-256 du chemin réel, en minuscules sous Windows et macOS. Conservation 7 jours, prolongée si la même sortie revient. Au-delà de 200 Mo, les plus anciens originaux non épinglés sont supprimés ([store.ts](../../src/storage/store.ts)).

## Variables d'environnement

| Variable | Utilisée par |
|---|---|
| `AION_DATA_DIR` | hook, serveur MCP, `aion` |
| `AION_MAX_STORE_MB` | limite de taille du stockage |
| `AION_PROJECT_DIR` | serveur MCP |
| `CLAUDE_PROJECT_DIR` | hook, serveur MCP |
| `CLAUDE_CONFIG_DIR` | dossier par défaut de `aion-report` et `aion replay` |
| `LOCALAPPDATA`, `XDG_DATA_HOME` | dossier de données |
