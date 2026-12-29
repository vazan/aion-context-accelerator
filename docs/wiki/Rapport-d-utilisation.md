[English version](Usage-report)

# Rapport d'utilisation

```sh
node dist/cli.js --since 14
```

Lit vos transcriptions locales de Claude Code, ne modifie et n'envoie rien, et n'affiche que des nombres et des noms de catégories.

| Option | Effet |
|---|---|
| `--since N` | les N derniers jours |
| `--exclude texte` | ignore les dossiers de projet contenant ce texte ; répétable |
| `--dir chemin` | autre dossier de transcriptions |
| `--json` | sortie lisible par une machine |

## Lire les résultats

- Le **coût** est une estimation aux tarifs publics de l'API, pas ce que facture un abonnement.
- Le **contexte par requête** compte tous les jetons d'entrée, en cache ou non.
- Un **long contexte réécrit en cache** signifie que la copie en cache a expiré ou a été perdue.
- Les **résultats d'outils** sont comptés en caractères.
