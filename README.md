# krzysztofryszawy.github.io

Personal page of Krzysztof Ryszawy, served by GitHub Pages: https://krzysztofryszawy.github.io/

The page is a small UNIX-style terminal. The content itself (name, links) is plain HTML in `index.html`, so it is also readable without JavaScript, by screen readers and by search engines.

## Structure

| File | Purpose |
| --- | --- |
| `index.html` | Page content and metadata |
| `terminal.js` | Entry module: terminal setup, keyboard handling |
| `commands.js` | Command registry and virtual files |
| `browser-features.js` | Clipboard, share, full screen, speech and sound |
| `config.js` | Terminal settings and boot screen text |
| `style.css` | Styles |
| `vendor/xterm/` | xterm.js, vendored (see its README) |
| `fonts/` | IBM Plex Mono |
| `.nojekyll` | Serves the files as they are, without Jekyll |

There is no build step. To preview locally, serve the folder with any static server, for example:

```
python3 -m http.server
```

and open http://localhost:8000/. ES modules do not load from `file://`.

## Credits

- [xterm.js](https://xtermjs.org/) with `@xterm/addon-fit` and `@xterm/addon-web-links`, by the xterm.js authors, [MIT License](vendor/xterm/LICENSE).
- [IBM Plex Mono](https://github.com/IBM/plex), by IBM Corp., [SIL Open Font License 1.1](fonts/OFL.txt).
