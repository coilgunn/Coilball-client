---
name: verify-coilball
description: Vérification locale complète de Coilball (build dist/, syntaxe bundle, cohérence IDs DOM, tests unitaires Node) avant tout commit/push ou déploiement Vercel.
---

# Vérification locale Coilball

Avant tout `git push` (preview/production) ou déploiement Vercel, exécuter :

```powershell
npm.cmd run verify
```

Ce script (`scripts/verify_coilball.mjs`) enchaîne :
1. `node build.mjs` (régénère `dist/`).
2. `node --check dist/game.js` (valide la syntaxe du bundle).
3. Vérification de cohérence des IDs DOM (`index.html` vs `getElementById('...')` littéraux dans `game.js` et `src/**/*.js`).
4. `node --test tests/*.test.js` (suite déterministe sans WebGL).

Toute étape en échec retourne un code de sortie non-zéro. Ne pas pousser vers Vercel tant que `npm.cmd run verify` n'est pas au vert.

Pour lancer uniquement les tests unitaires pendant le développement :

```powershell
npm.cmd test
```
