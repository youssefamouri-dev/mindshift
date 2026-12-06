# Collecte hors ligne ThinkWise

Les notebooks d’analyse environnementale et leur CSV servent de contexte historique. Leurs agrégats ne donnent aucun label de réussite au niveau d’un prompt. Les labels de cette expérience proviennent uniquement des tests TypeScript sur plusieurs réponses par effort.

## Reproduire une collecte

Depuis la racine du dépôt, avec Python 3.10+ et Docker actif pour la notation.

```sh
python evaluation/runner.py plan manifest.jsonl --repeats 3 --max-output-tokens 4096
python evaluation/runner.py grade manifest.jsonl responses.jsonl results/
```

Le manifeste fixe le prompt, le modèle et le budget et fait tourner l’ordre low–medium–high. Collecter les réponses dans l’ordre du manifeste avec les autres réglages identiques. Conserver ces réglages avec l’export. Le runner ne contacte aucun service. Préparer une image locale Node 24 avec prise en charge du TypeScript natif avant la notation. Passer son identifiant avec `--image` pour figer l’environnement.

Une ligne de réponses contient les champs `id`, `status` (completed ou incomplete), `model`, `effort`, `max_output_tokens`, `source` (TypeScript brut), `latency_ms` et `output_tokens` tels que mesurés par le collecteur. Un champ `error` facultatif documente les collectes incomplètes. Les tests tournent dans un conteneur sans réseau avec un montage en lecture seule. Ne réserver aucun secret au processus évalué.

`attempts.jsonl` fournit les verdicts et mesures par tentative. `labels.jsonl` fournit le plus faible effort dont toutes les répétitions passent, si les efforts inférieurs ont pu être évalués. Les lignes incomplètes et les tâches dont aucun effort ne réussit toutes les répétitions sont identifiables séparément. Les groupes de paraphrases sont à conserver ensemble lors des partitions.

Le prompt de déduplication est repris mot pour mot de `lib/comparison.ts`. La collecte de réponses réelles et le second prompt préparé par l’équipe restent à obtenir.


## Train the offline selector

Install scikit-learn in the Python environment, then run:

```sh
python evaluation/train_selector.py results/ report.json --model-out selector.joblib
```

The report contains the group split, validation-selected threshold and paired test metrics. A threshold of 1.01 means always use high. Whole families are held out when there are enough compatible families; otherwise the split holds out paraphrase groups. Fully evaluated prompts with no successful effort are excluded from classifier fitting and retained in evaluation. To score the real rules baseline, pass `--rules rules.json`, mapping task IDs to the rule outputs. Treat the report as preliminary with small held-out groups. Reload only model artifacts you generated yourself.

## Live pilot

The committed pilot manifest contains nine attempts for dedup-01. The optional collector sends prompts to the OpenAI Responses API, so run it only for the live collection stage. Set OPENAI_API_KEY in the environment of an authorized account. The selected account must support the exact model ID and the three reasoning efforts. The collector stops on an API error and can resume from the same response file. Grade locally with Docker running and the Node image already present.

```sh
python evaluation/collect.py evaluation/pilot/manifest.jsonl evaluation/pilot/responses.jsonl
python evaluation/runner.py grade evaluation/pilot/manifest.jsonl evaluation/pilot/responses.jsonl evaluation/pilot/results
```
