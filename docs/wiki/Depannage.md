[English version](Troubleshooting)

# Dépannage

| Symptôme | Que faire |
|---|---|
| Rien n'est raccourci | Souvent normal : voir [ce qui reste intact](Utiliser-le-plugin). Lancez `node dist/aion.js doctor` |
| `aion: <Erreur>; output left unchanged` | Le hook a échoué sans dommage. Vérifiez que le dossier de données est accessible en écriture |
| `No such output for this project, or it has expired.` | Plus de 7 jours, purgé, ou lancé depuis un autre dossier |
| `No transcript folder at …` | Indiquez `--dir` |
| `ExperimentalWarning: SQLite` | Sans gravité avec Node 22 |
| L'installation du dossier source échoue sous Windows | Utilisez `pnpm run bundle` et installez `release/`, voir [Installer](Installer) |
