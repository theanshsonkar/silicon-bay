[![Silicon Bay from above](docs/city.jpg)](https://silicon-bay.pages.dev)

# Silicon Bay

**A tiny, living Silicon Valley you can ride through in your browser.**

The city builds itself, then a gold self-driving cab picks you up and shows you round 37 companies. Take the wheel whenever you like. No app, no login, works on your phone.

### [Take the ride →](https://silicon-bay.pages.dev)

## What to look for

- A rocket that takes off, comes back and gets caught
- A chimney at OpenAI with other people's prompts coming out of it
- What happens to Theranos
- The little graveyard at Google
- 37 companies, each with a joke of its own

## Put your startup in the city

Nine plots are still free, and they cost nothing. You build the building, and if Ansh likes it, it moves in. Read [how it works](CONTRIBUTING.md).

## Run it yourself

You need [Node.js](https://nodejs.org) 22.18 or newer.

```
npm install
npm run dev
```

`npm run build` makes the finished website in `site/`. `npm test` runs the tests, which takes a few minutes.

## How it is made

| Folder | What is in it |
|---|---|
| `src/sim` | roads, traffic, people, the cab: everything that happens, without any drawing |
| `src/show` | the opening, the rocket, the small stories |
| `src/cam` | the camera |
| `src/layer`, `src/view` | drawing the city with WebGL 2 and Three.js |
| `src/sound`, `src/ui` | sound, buttons, cards |
| `city` | the city itself: the map, the texts, the finished models |
| `startups` | the buildings that startups send in, with an example |
| `tests` | tests, mostly rides through the city without a picture |

The buildings were modelled in Blender by code. The light is baked in, so that a phone can carry the whole city at up to 60 pictures a second. If a phone runs short, the picture gets a little softer; nothing is ever left out.

Everything was built by one person together with [Claude](https://claude.com), an AI. The ideas, choices and taste are human. The code and the models were written by Claude.

## Thanks and licences

Inspired by the opening of HBO's *Silicon Valley* and by [Silicon Baires](https://github.com/Aerolab/silicon-baires) by Aerolab. All models are our own. Everybody who helped without knowing it is in [CREDITS.md](CREDITS.md).

- Code: [MIT](LICENSE)
- Models and pictures of the city: [CC BY 4.0](LICENSE-CITY.md), please credit "Silicon Bay by Ansh"
- **Not included:** the names and marks of the companies. They belong to their owners.

**Fan-made parody. Not connected to any of these companies or to HBO.** Do you work at one of them, and does something bother you? Write to [@homelanderxyz](https://x.com/homelanderxyz) on X.
