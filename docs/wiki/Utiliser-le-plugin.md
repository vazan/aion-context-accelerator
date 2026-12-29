[English version](Using-the-plugin)

# Utiliser le plugin

Il n'y a rien à faire : travaillez avec Claude Code comme d'habitude. Quand une commande prise en charge produit beaucoup de lignes répétitives, Claude reçoit une version courte. Cet exemple vient d'une exécution réelle (via `aion run`) de 200 tests réussis et 1 échec :

```
[aion: 7 of 207 lines shown; full output: aion_recall handle=0c79cc6803f61ea442430cc6eff4f0e3]

> test
> node t.js

[aion: 200 line(s) omitted]
  ✗ rejects a bad token
Tests: 1 failed, 200 passed
```

Claude peut récupérer le texte complet avec l'outil `aion_recall`.

## Ce qui est raccourci

Tests, installations de paquets, compilations et linters, `git` (sauf `diff`/`show`), recherches dont `Grep` en mode contenu (5 correspondances par fichier), et JSON (espaces seulement).

## Ce qui reste intact

Les sorties de moins de 2 000 caractères ou au gain inférieur à 20 %, les commandes en échec, enchaînées ou avec tube, `npm run <script>`, les lectures de fichiers, les diffs, tout ce qui ressemble à un secret, et les très grandes sorties que Claude Code tronque déjà.

Astuce : une commande simple (`npm test`) peut être raccourcie ; `npm install && npm test` non.

Les réglages vont dans `aion.config.json` (votre dossier de données, ou la racine du projet, qui ne peut que durcir) : `enabled`, `retentionDays`, `maxStoreMb`, `skipCommands`, `wrapFailedCommands`. Claude peut aussi chercher dans les originaux avec `aion_search`.

## Commandes

Depuis le dossier du dépôt, ou avec le chemin complet de `dist/aion.js`.

| Commande | Effet |
|---|---|
| `node dist/aion.js stats` | volume raccourci (en caractères) |
| `node dist/aion.js recall <handle>` | affiche un original ; depuis la racine de votre projet |
| `node dist/aion.js pin <handle>` / `unpin` | conserver un original au-delà de 7 jours, ou arrêter |
| `node dist/aion.js audit` | dernières actions, sans contenu |
| `node dist/aion.js replay` | gain qu'auraient les filtres sur vos transcriptions |
| `node dist/aion.js purge` | efface les originaux expirés |
| `node dist/aion.js purge --all` | efface tout. **Irréversible** |
