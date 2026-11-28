# Vyanza

**Four apps. One answer.**

Vyanza is an Android app that estimates which food delivery app will cost you least for an order: Swiggy, Zomato, Toing or Ownly. It learns from the bills you record, runs entirely on your phone and needs no permissions, not even internet.

Estimates come from past bills, not live prices.

## Features

- Predicts the final bill for each app, with a likely range and the odds of it being the cheapest
- Price curves with a budget slider that show the chance of staying under any amount
- Discovers discount patterns and shows only those that hold up on unseen bills
- Suggests a cheaper time to order, or a small addition that unlocks a discount
- Learns how you trade money for waiting time
- Says so when there is not enough data
- Light and dark themes, editable history, backup and restore

## How it works

1. Genetic algorithms tune a similarity model over restaurant, basket size, time, weekday, recency, membership, payment and rain.
2. A second set evolves a readable discount rule for each app.
3. Bills are split by time: 60% to train, 20% to choose between models, 20% to test.
4. The evolved models must beat simple baselines in validation, or the baselines are used.
5. Past errors give the ranges, and simulations over them give the odds.

Five bills are needed to predict an app, and twenty in total before evolution starts.

## Structure

| Path | Purpose |
|---|---|
| `www/engine` | Genetic algorithm, prediction models and planning |
| `www/vyanza.js`, `www/vyanza.css` | Interface and themes |
| `www/silk.js`, `www/opening.js` | WebGL ribbons and opening animation |
| `www/chart.js` | Price curves and charts |
| `www/store.js` | Validated storage with recovery |
| `android` | Android shell |
| `test` | Tests, using synthetic bills |

## Run

```
npm test
python -m http.server 4173 --directory www
```

Then open `http://localhost:4173`.

## Build the APK

Requires Windows with Git Bash, a JDK, Python and the Android SDK (platform 36, build tools 36.0.0).

```
export VYANZA_KEY_PASS=your-password
bash build-apk.sh
```

## Privacy

Bills stay on the device. The app does not contact any food delivery service.

Vyanza is not affiliated with Swiggy, Zomato, Toing or Ownly.
