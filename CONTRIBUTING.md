# Put your startup in the city

Nine plots are free. You build your own building, Ansh says yes or no. A plot costs nothing and cannot be bought.

![The example: Sock Finder](docs/plot.jpg)

## How it works

1. Copy the folder [`startups/sock-finder`](startups/sock-finder) and give it the name of your startup.
2. Put your own building in it, as `building.glb`. Blender can export that, and so can most 3D programs.
3. Write your name, website, contact and what you do (at most 12 words) in `startup.json`.
4. Check it and see it in the city:

   ```
   npm install
   npm run plot -- your-startup free-6
   npm run dev
   ```

   It tells you what does not fit yet. When all is well, your building stands in the city, and `#view=bird` at the end of the address shows the city from above.
5. Open a pull request with **only your folder** and a picture of your building in the city.

If Ansh likes your building and your startup, it moves in, with your name, your text and a link to your website. There are only nine plots, so a good building can still get a no.

## Your building

| | |
|---|---|
| Size | in metres, middle of the plot at 0, foot at height 0 |
| Front | in Blender the side of -Y |
| Triangles | at most 10,000 |
| Colours | plain colours only, no pictures (textures) |
| File | at most 2 MB, no compression |

| Plot | Room, across x deep | Height |
|---|---|---|
| `free-1` | 48 x 38 m | 13.3 m |
| `free-2` | 44 x 36 m | 13.3 m |
| `free-3`, `free-4`, `free-5` | 28 x 28 m | 9.6 m |
| `free-6` | 26 x 26 m | 9.6 m |
| `free-7`, `free-8`, `free-9` | 26 x 24 m | 9.6 m |

Say in the pull request which plot you would like.

**What helps:** a joke that a stranger gets in three seconds, one clear shape, and your name on the building.

**What does not go in:** real people, insults, gambling, adult content, crypto tokens, copied characters or models.

Send only names, logos and models that you may use. With your pull request you allow them to be shown in the city, and your model goes under the same licence as the city ([CC BY 4.0](LICENSE-CITY.md)). Your name and logo stay yours.

## Found a mistake?

Open an issue and say which phone or computer and which browser you use. A screenshot helps a lot.
