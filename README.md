# AI-CADE

A home for the apps made with Claude, playable on a phone at <https://morganzw.github.io/Ai-Cade/>.

## Add an app

Upload the app's `.html` file to the `games` folder:

1. Open [the upload page](https://github.com/morganzw/Ai-Cade/upload/main/games).
2. Choose the file and tap **Commit changes**.

That's it. In a few minutes the app appears on the home page. A GitHub Action tidies the file name, takes the
screenshot, adds the Home button, adds the app to the list and republishes the site. If it doesn't appear, the
[Actions tab](https://github.com/morganzw/Ai-Cade/actions/workflows/add-app.yml) says why.

The app must be a single `.html` file. Its name on the home page comes from its `<title>`, and it goes on a shelf
called "New arrivals". To pick the shelf yourself, put this line in the app's `<head>` (or ask Claude to) before uploading:

```html
<meta name="aicade:shelf" content="Music makers">
```

Two things to ask Claude for when it makes the app:

- **Keep the top left corner clear** in a full-screen game, about 54 × 54 pixels, because the Home button sits there.
- **Keep images, sounds and data inside the file**, so the app also works offline.

## Change an app

- **Update it:** upload a new file with the same name as the one in `games`. The list and screenshot stay as they are.
- **Rename, move or reorder it:** edit [`games.json`](games.json). Each app is one line, under its shelf.
- **Use a different screenshot:** replace its picture in `t`, a 400 × 300 `.jpg` with the same name as the app.
- **Group versions together:** give one line several `versions`, each with a `label`, as Vector Line does.
- **Remove it:** delete its line in `games.json`, its file in `games` and its picture in `t`.

## Add an app from a computer

Put the file in `games`, then run this and commit the result. It needs Node and Chrome.

```sh
npm install --no-save playwright-core
node tools/add-app.mjs
```
