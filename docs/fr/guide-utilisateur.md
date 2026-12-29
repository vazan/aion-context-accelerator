# Guide utilisateur

[English](../user-guide.md)

## Prérequis

- Node 22.17 ou plus récent (le stockage utilise `node:sqlite`, intégré)
- pnpm, pour construire
- Claude Code, pour le plugin. Le comportement des hooks a été observé avec la 2.1.358 sous Windows.

## Construire

```sh
pnpm install --frozen-lockfile
pnpm run build
```

Le build écrit `dist/`. Reconstruisez après chaque mise à jour des sources.

`aion` et `aion-report` ne sont pas ajoutés à votre `PATH`. Utilisez `node dist/aion.js` et `node dist/cli.js`, depuis ce dossier ou avec un chemin complet.

## Le plugin

### Le charger pour une session

Depuis le projet sur lequel vous voulez travailler :

```sh
claude --plugin-dir "/chemin/vers/ce/dossier"
```

### Ou l'installer

```sh
pnpm run bundle
claude plugin marketplace add "/chemin/vers/ce/dossier/release"
claude plugin install aion-context@aion
```

`bundle` écrit `release/`, un plugin sans dépendance à installer. Claude Code le lit depuis ce dossier : conservez-le, et relancez `bundle` après une mise à jour. L'installation directe du dossier source échoue sous Windows.

### Ce que vous verrez

Quand une commande prise en charge produit beaucoup de lignes répétitives, le modèle reçoit une version courte. Exemple réellement exécuté, avec `aion run` sur un script de 200 tests réussis et 1 échec :

```
[aion: 7 of 207 lines shown; full output: aion_recall handle=0c79cc6803f61ea442430cc6eff4f0e3]

> test
> node t.js

[aion: 200 line(s) omitted]
  ✗ rejects a bad token
Tests: 1 failed, 200 passed
```

Le modèle retrouve l'original avec l'outil `aion_recall`. Vous n'avez rien à faire.

### Ce qui est raccourci

| Sortie de | Ce qui est retiré |
|---|---|
| lanceurs de tests | lignes de tests réussis, suites répétitives |
| gestionnaires de paquets (`npm`, `pnpm`, `yarn`, `pip`), sauf `… run <script>` | lignes de téléchargement et de progression, suites répétitives |
| commandes qui produisent du JSON (`gh`, `curl`, `kubectl`, `aws`, `--json`, …) | uniquement les espaces de mise en page ; valeurs inchangées |
| compilateurs et linters | lignes de progression, suites répétitives |
| `git` (sauf `diff` et `show`) | conseils d'usage et progression des transferts |
| recherches, dont `Grep` en mode contenu | correspondances au-delà de la cinquième par fichier |

La sortie reste **intacte** dans chacun de ces cas :

- moins de 2 000 caractères, ou gain inférieur à 20 %
- commande **en échec** : le hook n'est pas appelé (voir `aion run`)
- commande enchaînée ou avec tube (`&&`, `;`, `|`, redirections), sauf un `cd … &&` initial et un `2>&1` final
- commande non reconnue
- présence apparente d'un secret
- sortie si grande (environ 30 000 caractères) que Claude Code n'en montre déjà qu'un aperçu
- commande interrompue, ou image
- la moindre erreur : le hook laisse tout passer

Les lectures de fichiers (`Read`, `cat`, `head`, …) et `git diff` ne sont jamais raccourcis.

### Suivre et nettoyer

| Commande | Effet |
|---|---|
| `node dist/aion.js stats` | totaux en caractères (pas en jetons) de ce qui est encore conservé |
| `node dist/aion.js recall <handle>` | affiche un original ; à lancer depuis la racine du projet |
| `node dist/aion.js pin <handle>` / `unpin` | conserve un original au-delà de 7 jours, ou arrête |
| `node dist/aion.js audit` | dernières actions, sans contenu |
| `node dist/aion.js doctor` | vérifie l'installation |
| `node dist/aion.js purge` | efface les originaux expirés (fait aussi à chaque démarrage de session) |
| `node dist/aion.js purge --all` | efface tous les originaux de tous les projets et le registre de la passerelle. **Irréversible.** |

### Retirer le plugin

1. S'il est installé : `claude plugin uninstall aion-context@aion`, puis `claude plugin marketplace remove aion`. Sinon, lancez Claude Code sans `--plugin-dir`.
2. Pour effacer aussi les données, supprimez le [dossier de données](reference.md#dossier-de-données), clé comprise.

`--plugin-dir` ne modifie aucun réglage ; l'installation inscrit le plugin dans vos réglages utilisateur de Claude Code.

## Commandes en échec : `aion run`

Claude Code ne permet pas à un hook de remplacer la sortie d'une commande en échec. Passez-la par l'enveloppe ; le code de sortie est conservé :

```sh
node /chemin/vers/ce/dossier/dist/aion.js run "npm test"
```

La commande s'exécute dans le shell par défaut du système (`cmd.exe` sous Windows) et la sortie s'affiche à la fin, pas au fil de l'eau.

### Ou envelopper les commandes automatiquement

Avec `"wrapFailedCommands": true` dans **votre** fichier de réglages (ci-dessous), les commandes uniques de test, de build et de paquets lancées par l'outil `Bash` sont réécrites pour faire passer leur sortie par `aion filter` : les sorties en échec sont alors raccourcies aussi. Le code de sortie est conservé ; stderr est fusionné avec stdout. L'option est désactivée par défaut car elle change ce que voient vos règles de permission : une règle comme `Bash(npm test:*)` ne couvre plus toute la commande, donc on vous demande votre accord, et une exécution non interactive refuse. `PowerShell` et les commandes commençant par `cd` ne sont pas enveloppés.

## Réglages

`aion.config.json` dans le dossier de données (le vôtre), puis à la racine du projet. `node dist/aion.js config`, lancé depuis le projet, montre ce qui s'applique.

| Clé | Défaut | Un fichier de projet peut |
|---|---|---|
| `enabled` | true | seulement désactiver |
| `retentionDays` | 7 | seulement réduire |
| `maxStoreMb` | 200 | seulement réduire |
| `skipCommands` (liste de débuts de commande) | [] | seulement ajouter |
| `wrapFailedCommands` | false | seulement désactiver |

Un fichier invalide désactive le raccourcissement jusqu'à correction ; `node dist/aion.js doctor` le nomme.

Claude peut aussi chercher dans les originaux avec l'outil `aion_search`, et les recherches raccourcies indiquent les numéros de ligne omis.

## Choisir le modèle des sous-agents

Désactivé par défaut. Dans **votre** fichier de réglages :

```json
{ "subagentModels": { "*": "sonnet", "Explore": "haiku" } }
```

Les clés sont des noms de types de sous-agents, `*` accepté ; la plus précise l'emporte. Un modèle demandé dans l'appel est conservé. Une règle **remplace le modèle défini par l'agent lui-même** : ne nommez que les agents à changer. Un fichier de projet ne peut pas choisir les modèles ; `"subagentModels": {}` y désactive le routage.

```sh
node dist/aion.js route --since 14
```

montre ce que vos règles auraient coûté sur vos transcriptions. Le calcul reprend les mêmes jetons et ne dit rien de la qualité : voir [la mesure](../09-routing.md) (en anglais).

## La passerelle

Réservée aux sessions avec **clé d'API** ; les connexions par abonnement sont refusées.

```sh
node dist/aion.js gateway
```

Elle affiche une valeur `ANTHROPIC_BASE_URL` à définir pour la session Claude Code. Lancez-la depuis la racine du projet, laissez-la tourner toute la session et chargez aussi le plugin pour que `aion_recall` fonctionne. `--pass-through` transmet tout sans modification.

Elle écoute sur 127.0.0.1, n'envoie qu'à api.anthropic.com et ne raccourcit que les résultats d'outils nouveaux dans une requête. Ses choix sont mémorisés 30 jours. N'exécutez pas `purge --all` et n'ajoutez pas la passerelle au milieu d'une session.

### Options de la passerelle (désactivées par défaut)

`--clear-old-tool-results` demande à l'API d'effacer les anciens résultats d'outils (bêta). Claude Code garde son historique complet, mais chaque effacement réécrit le cache d'invite, et Claude peut devoir relire quelque chose. Non essayé avec la vraie API.

`--backend http://hôte:8000 --backend-model <modèle> --backend-tools WebFetch` résume la prose longue des outils listés sur un serveur que vous gérez (compatible OpenAI, par exemple vLLM). **C'est avec perte.** Code, diffs, JSON, erreurs, secrets, lectures de fichiers et sorties du shell ne sont jamais envoyés ; l'original est conservé et rappelable ; en cas d'erreur ou de délai dépassé, le texte reste intact. Si le serveur exige une clé, ajoutez `--backend-key` pour la saisir masquée, ou définissez `AION_BACKEND_API_KEY` ; elle reste en mémoire seulement. Vérifiez d'abord le serveur avec `node dist/aion.js backend-test --backend <url> --backend-model <modèle> --backend-key`, qui envoie un texte inventé. En `http` simple, la clé et le texte circulent en clair sur votre réseau.

## Combien cela économiserait-il ?

```sh
node dist/aion.js replay
```

Applique les filtres à vos transcriptions. Rien n'est stocké ni envoyé ; seuls des nombres sont affichés.

## Le rapport d'utilisation

```sh
node dist/cli.js
```

| Option | Effet |
|---|---|
| `--since 14` | les 14 derniers jours seulement |
| `--exclude nom` | ignore les dossiers de projet dont le nom contient `nom` ; répétable |
| `--dir chemin` | autre dossier de transcriptions (par défaut `$CLAUDE_CONFIG_DIR/projects`, sinon `~/.claude/projects`) |
| `--json` | sortie lisible par une machine |
| `--help` | liste des options |

Il ne fait que lire, et n'affiche que des nombres et des noms de catégories fixes.

- Le **coût** est une estimation aux tarifs publics de l'API ([pricing.ts](../../src/pricing.ts)). Un abonnement ne facture pas et ne compte pas ainsi.
- Le **contexte par requête** regroupe tous les jetons d'entrée, en cache ou non.
- Un **long contexte réécrit en cache** signifie que la copie en cache a expiré ou a été perdue.
- Les **résultats d'outils** sont mesurés en caractères.
- Le format des transcriptions n'est pas documenté et peut changer à chaque version.

## Dépannage

| Symptôme | Cause probable et solution |
|---|---|
| Rien n'est jamais raccourci | Voir la liste ci-dessus. Vérifiez que `dist/` existe et que le plugin est chargé |
| `aion: <Erreur>; output left unchanged` | Le hook a échoué, l'original a été gardé. Vérifiez que le dossier de données est accessible en écriture et que `key` fait 32 octets |
| `No such output for this project, or it has expired.` | Plus de 7 jours, purge, ou autre dossier de projet |
| `No transcript folder at …` | Indiquez `--dir` |
| `ExperimentalWarning: SQLite …` | Sans gravité avec Node 22 |
| Des requêtes sans prix | Modèle absent de `src/pricing.ts` ; exclu du coût |
