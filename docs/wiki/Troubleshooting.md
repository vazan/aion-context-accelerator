[Version française](Depannage)

# Troubleshooting

| Symptom | What to do |
|---|---|
| Nothing is shortened | Often expected: see [what is left alone](Using-the-plugin). Run `node dist/aion.js doctor` |
| `aion: <ErrorName>; output left unchanged` | The hook failed safely. Check the data folder is writable |
| `No such output for this project, or it has expired.` | Older than 7 days, purged, or run from another folder |
| `No transcript folder at …` | Pass `--dir` |
| `ExperimentalWarning: SQLite` | Harmless on Node 22 |
| Installing the source folder fails on Windows | Use `pnpm run bundle` and install `release/`, see [Install](Install) |
