[English version](Privacy-and-data)

# Confidentialité et données

- Aucune télémétrie. Seule la passerelle facultative utilise le réseau : vers api.anthropic.com et, avec `--backend`, vers votre serveur de résumé (HTTPS hors de votre machine).
- Les originaux raccourcis sont stockés localement, **sans chiffrement**, 7 jours, ou tant qu'ils sont épinglés. Au-delà de 200 Mo, les plus anciens non épinglés sont supprimés.
- Une sortie qui ressemble à un secret n'est ni raccourcie ni stockée. **La détection est incomplète.**

| Système | Dossier de données |
|---|---|
| Windows | `%LOCALAPPDATA%\aion` |
| macOS | `~/Library/Application Support/aion` |
| Linux | `~/.local/share/aion` (ou `$XDG_DATA_HOME/aion`) |

`AION_DATA_DIR` permet de choisir un autre dossier.

## Si un secret a été stocké

```sh
node dist/aion.js purge --all
```

Irréversible. Changez aussi le secret : Claude a vu la sortie.
