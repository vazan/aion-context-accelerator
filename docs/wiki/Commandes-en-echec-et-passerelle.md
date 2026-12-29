[English version](Failed-commands-and-gateway)

# Commandes en échec et passerelle

Claude Code ne permet pas à un plugin de remplacer la sortie d'une commande en échec. Trois solutions.

## Enveloppe automatique (désactivée par défaut)

Mettez `{"wrapFailedCommands": true}` dans `aion.config.json`, dans votre [dossier de données](Confidentialite-et-donnees). Les commandes uniques de test, de build et de paquets sont alors raccourcies même en échec. Les règles de permission étroites comme `Bash(npm test:*)` ne correspondent plus à la commande réécrite : votre accord est demandé.

## `aion run`

```sh
node /chemin/vers/aion-context-accelerator/dist/aion.js run "npm test"
```

Le code de sortie est conservé. La commande s'exécute dans le shell du système (`cmd.exe` sous Windows) et la sortie apparaît à la fin.

## Passerelle (clés d'API seulement)

Les connexions par abonnement sont refusées. Depuis la racine de votre projet :

```sh
node /chemin/vers/aion-context-accelerator/dist/aion.js gateway
```

Elle affiche un `ANTHROPIC_BASE_URL`. Définissez-le pour votre session Claude Code et chargez aussi le plugin pour que `aion_recall` fonctionne.

- Laissez-la tourner toute la session.
- Ne l'ajoutez pas, et n'exécutez pas `purge --all`, en cours de session.
- L'URL contient un secret : ne la partagez pas.
- `--pass-through` transmet tout sans modification.

Elle a été testée face à une fausse API locale, pas la vraie.

### Options (désactivées par défaut)

| Option | Effet |
|---|---|
| `--clear-old-tool-results` | demande à l'API d'effacer les anciens résultats d'outils (bêta). Chaque effacement réécrit le cache d'invite, et Claude peut devoir relire. Non essayé avec la vraie API |
| `--backend http://hôte:8000 --backend-model <modèle> --backend-tools WebFetch` | **avec perte** : résume la prose longue des outils listés sur votre propre serveur compatible OpenAI. L'original reste récupérable. Testé avec un faux serveur seulement |
