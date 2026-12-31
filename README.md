<p align="center">
  <img src="public/rt_favicon.png" alt="Rhythm Typer" width="400"/>
</p>

<h1 align="center">Rhythm Typer</h1>

<p align="center">The free browser-based rhythm game that uses your whole keyboard!</p>

<p align="center">
  <a href="https://discord.gg/mgrE9Raf6Y"><img src="https://img.shields.io/discord/1394764409913741342?label=Discord&logo=discord&logoColor=white&color=5865F2" alt="Discord"></a>
</p>

## About

Rhythm Typer is a free and open-source rhythm game. The game is built with
React, TypeScript and Vite, the server with Express and PostgreSQL, sign-in and
multiplayer with Firebase, and the desktop app with Electron.

Play it at [rhythmtyper.net](https://rhythmtyper.net), or download the desktop
app for Windows, macOS or Linux from the [releases page](../../releases), which
blocks browser shortcuts and features Discord rich presence.

## Running it locally

1. Install [Node.js](https://nodejs.org/) 22.18 or newer,
   [PostgreSQL](https://www.postgresql.org/download/) 16 or newer, and
   [Java](https://adoptium.net/) 21 or newer.
2. Clone this repository and open its folder.
3. Install the packages:
   ```bash
   npm install
   ```
4. Set up the local database:
   ```bash
   npm run setup
   ```
   By default this connects to `postgresql://localhost:5432/rhythm_typer_dev`
   using your OS username without a password.
   - **Windows:** during step 1, the PostgreSQL installer asks you to choose a
     password for the `postgres` user. Replace `<password>` with that password
     (URL-encoding special characters like `@`, `#`, `%`, `:` or `/`) in the
     same PowerShell window before running `npm run setup` and `npm run dev:all`
     (or save `DATABASE_URL` as a User environment variable):
     ```powershell
     $env:DATABASE_URL = "postgresql://postgres:<password>@localhost:5432/rhythm_typer_dev"
     ```
   - **Linux:** start PostgreSQL (`sudo systemctl start postgresql`), run
     `sudo -iu postgres createuser -sP "$USER"` and choose a password when
     prompted, then replace `<password>` with that password before running
     `npm run setup` and `npm run dev:all`:
     ```bash
     export DATABASE_URL="postgresql://$USER:<password>@localhost:5432/rhythm_typer_dev"
     ```
     (On distros that allow passwordless `trust` auth on `localhost`,
     `createuser -s "$USER"` works without setting `DATABASE_URL`.)
5. Start the game:
   ```bash
   npm run dev:all
   ```
6. Open <http://localhost:5173> and sign up with any email. The verification
   link is printed in the terminal, and on the Logs page at
   <http://localhost:4000/logs>.

## Contributing

Pull requests are welcome! Keep each one to one change, check it in the
running game, and make sure lint, knip, the typechecks and the tests pass (CI
runs them).

## License

The code is [MIT](LICENSE). `vendor/soundtouch/` is LGPL-2.1.

Sounds: `applause`, `combobreak`, `failsound` and `typesound` in
`public/sounds/` are from [osu!resources](https://github.com/ppy/osu-resources)
by ppy Pty Ltd, CC-BY-NC 4.0. The hitsounds in
`public/hitsounds/` and `hitsound`, `burstsound` and `correctsound` come from
osu!, community osu! skins or unknown sources, are not covered by the MIT
license. `buttonsound` is from Kenney's
Interface Sounds (CC0).
