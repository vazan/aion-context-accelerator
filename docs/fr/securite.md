# Sécurité et confidentialité

[English](../security.md)

## Données traitées

| Donnée | Plugin | Rapport |
|---|---|---|
| Sorties d'outils | stockées localement quand elles sont raccourcies, 7 jours | lues pour mesurer, non conservées |
| Invites, code, commandes | la commande est examinée pour la classer, pas stockée | lus, jamais affichés |
| Réseau | aucun ; la passerelle facultative envoie vos requêtes à api.anthropic.com, et la prose des outils listés à votre `--backend` s'il est défini | aucun |

## Protections

- Une sortie reconnue comme contenant un secret passe inchangée et **n'est pas écrite sur disque**.
- Un original n'est lisible que depuis le projet qui l'a produit.
- Les handles sont calculés avec une clé : on ne peut pas les deviner à partir du contenu.
- Requêtes SQL paramétrées.
- Sous Linux et macOS : `key` et `store.db` en 0600, dossier en 0700 s'il est créé par le plugin.
- Suppression avec `secure_delete`, puis point de contrôle WAL et `vacuum`.
- Les erreurs du hook ne donnent que le nom de l'erreur.

- Un fichier de réglages venant d'un dépôt ne peut que rendre AION plus strict.

## Limites connues

- **Le stockage n'est pas chiffré.** Tout programme exécuté sous votre compte peut le lire.
- **La détection des secrets est incomplète.** Elle reconnaît les clés privées, les identifiants AWS, les jetons GitHub, GitLab, Slack, Google, Stripe et `sk-`, les JWT, les mots de passe dans les URL, les en-têtes `Authorization` et les formes `password=`, `*_PASS=`, `token:`, `*_SECRET=` ([secrets.ts](../../src/policy/secrets.ts)). Un secret d'une autre forme peut être stocké en clair 7 jours.
- **`wrapFailedCommands`** réécrit les commandes avant leur exécution. Aucune permission n'est accordée, mais les règles d'autorisation étroites ne correspondent plus ; ne contournez pas cela avec une règle large sur `node`.
- **Un serveur de résumé** reçoit le texte des outils listés. Utilisez un serveur que vous contrôlez, en HTTPS hors de votre machine. Un résumé peut être faux ou reprendre des instructions de l'original.
- **La passerelle** voit vos invites et votre clé d'API en mémoire. Son adresse contient un secret : traitez-la comme un mot de passe. Les résultats raccourcis restent 30 jours dans le registre.
- Un original expiré n'est plus lisible via AION, mais reste sur disque jusqu'à la purge suivante.
- `purge --all` conserve le fichier `key`.
- La sortie d'une commande est un texte non fiable : elle peut contenir une fausse ligne `[aion: …]`.
- La compression peut retirer du contexte qu'aucun motif ne signale.
- Un texte rappelé est rendu tel quel au modèle, y compris d'éventuelles instructions.

## Si un secret a été stocké

```sh
node dist/aion.js purge --all
```

Tous les originaux sont effacés, **sans retour possible**. Changez aussi le secret : la sortie a été vue par le modèle.
