# Fruit Slicing

[Tiếng Việt](README.md) | English

[![Build and deploy](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml/badge.svg)](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-eab04a.svg)](LICENSE)

**[Play now](https://konnn04.github.io/vibe-fruit-slicing/)**

![Gameplay](docs/gameplay.jpg)

A 3D fruit slicing game you play with your hands through the webcam. Pinch your thumb and index finger to draw the blade, swing to slice, open your hand to put it away. With a blurry camera, switch to the pointing gesture in Settings. Works with one or two hands, a mouse or touch.

## Run it

```bash
git clone https://github.com/konnn04/vibe-fruit-slicing.git
cd vibe-fruit-slicing
pnpm install
pnpm dev
```

You need Node 22.12+, [pnpm](https://pnpm.io/installation) and a recent Chrome or Edge. A GPU is not required. The camera only works on `localhost` or HTTPS. `pnpm build` writes a static site to `dist/`.

## Modes

| Mode | Rules |
| --- | --- |
| Three lives | A dropped fruit or a bomb costs one life. A durian shows up every 500 to 900 points or so |
| 60 seconds | Golden starfruit (double points), hot chili (fruit rain), ice melon (slow motion). Bombs take away 50 points. Ends with a durian |
| Chill | 90 seconds, no bombs, no lives |

Three or more fruit in one swing earns a combo bonus. A cut through the dead center adds 10 points. Halves can be sliced again.

Keys: `P` or `Esc` pause, `M` mute, `F` full screen, `V` switch the camera background between lacquer and original.

## Hand tracking tips

- Sit 0.6 to 1.5 m from the camera with light on your front. In a dark room your hand blurs when you swing.
- If the blade does not appear, open Settings and move "Gesture sensitivity" to the right.
- If your hand keeps leaving the camera view, raise the play area margins.
- On a slow computer, track one hand only.

## Turning on the GPU

The game runs without a GPU, at lower detail. For High quality:

1. Open `edge://settings/system` or `chrome://settings/system` and turn on graphics acceleration.
2. On Windows: Settings, System, Display, Graphics. Add your browser and choose High performance.
3. Close the browser completely and reopen it. If that does not help, update your graphics driver.
4. Check `edge://gpu` or `chrome://gpu`: the WebGL2 line should say "Hardware accelerated".

## Languages

The game comes in Vietnamese and English. It follows your browser language the first time; change it with the `EN`/`VI` button or in Settings. Text lives in `src/i18n/vi.ts` and `src/i18n/en.ts`, and the build fails if a string is missing from either one.

## Deploying

Every push to `main` type-checks, builds and publishes `dist/` to the `gh-pages` branch through GitHub Actions. Pull requests are only built. After the first run, turn it on once in **Settings → Pages → Deploy from a branch → `gh-pages` / `(root)`**.

## Privacy

Camera images are processed on your device. The MediaPipe library sends performance metrics (no images) to Google.

## License

Source code is under [MIT](LICENSE). Libraries, the hand tracking model and fonts keep their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
