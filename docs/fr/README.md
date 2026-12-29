# AION Context Accelerator : documentation en français

[English version](../README.md)

Outils locaux pour Claude Code, sans télémétrie ni dépendance à l'exécution. Seule la passerelle, facultative, ouvre une connexion. Version décrite : 0.5.0.

| Outil | Rôle |
|---|---|
| **Plugin** `aion-context` | raccourcit les sorties de commandes bavardes avant que le modèle les lise, et conserve l'original 7 jours pour pouvoir le rappeler |
| **Passerelle** `aion gateway` | proxy local facultatif pour les sessions avec clé d'API ; raccourcit aussi les commandes en échec |
| **Rapport** `aion-report` | montre où vont vos jetons et le coût équivalent API, à partir des transcriptions locales |

**N'attendez que très peu du plugin.** Rejoués hors ligne sur les transcriptions de l'auteur (21 412 résultats d'outils), les filtres auraient retiré **0,16 % des caractères** : la plupart proviennent de commandes enchaînées et de lectures de fichiers, volontairement laissées intactes. Mesurez chez vous avec `node dist/aion.js replay`. Dans un [test A/B synthétique](../08-benchmark.md) (en anglais), les réponses sont restées correctes et le coût a baissé là où un filtre s'appliquait, mais aucun ne s'est appliqué quand Claude choisissait lui-même sa commande.

## Pages

| Page | Pour |
|---|---|
| [Guide utilisateur](guide-utilisateur.md) | installer et utiliser |
| [Référence](reference.md) | comportement exact des commandes, outils et règles |
| [Architecture](architecture.md) | comment c'est construit |
| [Sécurité et confidentialité](securite.md) | ce qui est conservé et ce qui peut mal tourner |
| [Développement](developpement.md) | modifier le code |

Les documents de conception et les mesures (`docs/01` à `docs/08`) n'existent qu'en anglais : ce sont des archives du projet, voir l'[index anglais](../README.md).

## État des vérifications

| Système | Node | Vérifié |
|---|---|---|
| Windows x64 | 22 | typage, 41 tests, build ; installation et retrait du plugin ; plugin et passerelle avec Claude Code 2.1.358 (passerelle face à une fausse API locale) |
| Linux x64, Debian bookworm (Docker) | 22, 24 | installation propre, typage, 41 tests, build ; tests aussi sans réseau |
| macOS, ARM64, Node 24 sous Windows | | non testé |

Source : le [README du projet](../../README.md#status). Licence Apache-2.0.
