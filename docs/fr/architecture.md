# Architecture

[English](../architecture.md)

Un seul paquet TypeScript, en ESM, sans dépendance à l'exécution. Le plugin et la passerelle partagent le même chemin de filtrage ; le rapport est à part et partage `classify.ts` avec eux (`aion replay` réutilise aussi `transcripts.ts`).

## Modules

| Chemin | Responsabilité |
|---|---|
| `src/plugin/hook.ts` | processus du hook : lit les données, laisse passer en cas d'erreur |
| `src/plugin/replace.ts` | décide s'il faut remplacer un résultat |
| `src/plugin/mcp.ts` | serveur MCP : rappel, recherche et statistiques |
| `src/plugin/wrap.ts` | réécriture facultative des commandes |
| `src/policy/config.ts` | fichiers de réglages |
| `src/context/shrink.ts` | vérifie, compresse, stocke, marque : commun au hook, à l'enveloppe et à la passerelle |
| `src/gateway/` | proxy local et réécriture des requêtes |
| `src/replay.ts` | mesure hors ligne sur les transcriptions |
| `src/filters/compress.ts` | compression déterministe et ses garanties |
| `src/policy/secrets.ts` | détecteur de secrets |
| `src/storage/store.ts` | stockage SQLite, handles, identité de projet, conservation |
| `src/aion.ts` | commande `aion` |
| `src/classify.ts` | commande → catégorie |
| `src/transcripts.ts`, `analyze.ts`, `pricing.ts`, `render.ts`, `cli.ts` | rapport `aion-report` |

Un test impose le sens des imports et vérifie que seule la passerelle peut ouvrir une connexion.

## Flux du plugin

```mermaid
flowchart TD
  T[Résultat Bash, PowerShell ou Grep] --> H[hook]
  H --> R{pris en charge, une seule commande,<br/>aucun secret ?}
  R -- non --> U[original conservé]
  R -- oui --> C{compression :<br/>au moins 20 % de gain ?}
  C -- non --> U
  C -- oui --> S[(stockage de l'original)]
  S -- échec --> U
  S -- ok --> M[le modèle reçoit marqueur + texte court]
  M -. aion_recall handle .-> V[serveur MCP] --> S
```

## Principes

1. **Compresser une fois, avant la première lecture par le modèle.** Les messages antérieurs ne sont jamais modifiés.
2. **Stocker d'abord.** Sans sauvegarde de l'original, rien n'est remplacé.
3. **Laisser passer en cas d'erreur.**
4. **Dans le doute, ne rien faire.**
5. **Rester déterministe.**
6. **Aucun réseau, sauf la passerelle,** vers une destination fixe et, seulement avec `--backend`, vers ce serveur de résumé.

## Flux du rapport

`findTranscripts` → `load` (lit chaque `.jsonl`, déduplique) → `analyze` → `render` ou JSON.

## Décisions

Le périmètre de l'accélérateur complet a été réduit après avoir mesuré un gain plafond faible ([plan](../04-plan.md), D6 ; [mesures](../07-m0-findings.md)). L'implémentation a ensuite repris (D7). Ce qui est construit ou manquant est suivi dans la [traçabilité](../state/TRACEABILITY.md).
