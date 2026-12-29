# Développement

[English](../development.md)

Node 22.17 ou plus récent, pnpm 11.15.1.

```sh
pnpm install --frozen-lockfile
```

| Commande | Effet |
|---|---|
| `pnpm run typecheck` | vérifie les types de `src` et `test` |
| `pnpm test` | compile dans `build/` puis lance `node:test` |
| `pnpm run build` | compile `src` dans `dist/` |
| `pnpm run bundle` | construit le plugin installable dans `release/` |
| `pnpm sbom --sbom-format cyclonedx --lockfile-only > sbom.cdx.json` | rafraîchit la nomenclature logicielle |
| `pnpm run report` | construit et lance le rapport |
| `claude plugin validate .` | vérifie le manifeste du plugin |

| Fichier de test | Couvre |
|---|---|
| `test/accelerator.test.ts` | filtres, secrets, stockage, processus du hook et MCP, sens des imports |
| `test/gateway.test.ts` | passerelle, réécriture, effacement, résumé, épinglage, filtre JSON, limite de stockage, enveloppe, rejeu |
| `test/config.test.ts` | réglages, hook d'enveloppe, recherche |
| `test/report.test.ts` | comptage, prix, classement, confidentialité de la sortie, ligne de commande |

Vérification Linux :

```sh
docker build -f test.Dockerfile --build-arg NODE=24 --progress plain .
```

Le [flux CI](../../.github/workflows/ci.yml) se lance à la main et n'a jamais tourné (limite de facturation GitHub Actions).

## Conventions

TypeScript strict, `erasableSyntaxOnly`, ESM, aucune dépendance à l'exécution, imports uniquement vers les couches inférieures.

## Modifier le comportement

| Besoin | Où |
|---|---|
| Nouveau motif de bruit | `NOISE` dans [compress.ts](../../src/filters/compress.ts), avec un test ; ne jamais retirer une ligne de problème |
| Nouvelle commande reconnue | `RULES` dans [classify.ts](../../src/classify.ts) ; la première règle qui correspond gagne |
| Nouveau format de secret | [secrets.ts](../../src/policy/secrets.ts), avec des valeurs inventées dans les tests |
| Mise à jour des prix | `TABLE` et `PRICES_AS_OF` dans [pricing.ts](../../src/pricing.ts), depuis la page officielle |
| Autre outil | vérifier d'abord la forme réelle du résultat, puis `hooks/hooks.json` et [replace.ts](../../src/plugin/replace.ts) |

## Publication

Le paquet est `private`. Publier demande l'accord du propriétaire. La version figure dans `package.json`, `.claude-plugin/plugin.json` et `src/plugin/mcp.ts` ; gardez-les identiques.
