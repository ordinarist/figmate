# Figmate

*From Conversation to Creation*

**English** · [Tiếng Việt](README.vi.md)

Chat with Claude inside Figma: build a mobile version, fix a layout, or ask about the design. Figmate runs on the Claude plan you are signed in to on your Mac. It does not use Figma AI credits or the Figma MCP server, and it works with a free Figma account.

## Requirements

- A Mac. Only Apple silicon has been tested.
- [Figma Desktop](https://www.figma.com/downloads/)
- [Node.js](https://nodejs.org) 22.18 or later
- A Claude plan that includes Claude Code

You do not need to install Claude Code yourself. Figmate brings its own copy.

## Install

**1. Get the code.** Unzip `figmate-<version>.zip`, or clone the repository:

```bash
git clone https://github.com/ordinarist/figmate.git figmate
```

**2. Run the installer** from the folder you just made:

```bash
cd figmate
bash install.sh
```

It copies Figmate to `~/.figmate/app`, installs its libraries, and sets up a small background service, called the bridge, that starts with your Mac. If you are not signed in to Claude, it opens the browser. Terminal messages are in Vietnamese for now. Add `--dry-run` to see the steps without changing anything.

**3. Add the plugin to Figma.** You only do this once:

1. In Figma Desktop, open a design file and choose **Plugins → Development → Import plugin from manifest…**
2. Press Cmd+Shift+G and paste `~/.figmate/app/dist/manifest.json`.

To open it from then on, choose **Plugins → Development → Figmate**.

### Update, sign in again, remove

| To | Do this |
|---|---|
| Update | Get the new version and run `bash install.sh` again, then reopen the plugin. Chats are kept. |
| Sign in again | `bash ~/.figmate/app/install.sh --login` |
| Remove | `bash ~/.figmate/app/install.sh --remove`. Chats stay in `~/.figmate/chats`. |

## Use

Select a frame and say what you want, for example "Make a 390px mobile version".

- **Layers:** selected layers appear above the message box. Pin one to keep it when you select something else.
- **Shortcuts:** type `@` for a layer, `{` for a variable or style, `/` for a command.
- **Images:** paste or drag up to 5 into the message. Claude can look at them and place them in the design.
- **AI level:** the button under the message box sets it for the next message.
  - **Auto** picks a level for each message, and never moves down within a chat.
  - **Basic (Haiku)** is for text, colour and spacing.
  - **Balanced (Sonnet)** is for sections and most pages.
  - **Advanced (Opus)** is for whole pages and hard layouts.
- **Chats:** the back arrow opens the chat list. **Customize**, at the bottom of the list, holds design rules for this file and is sent with every chat.
- **Undo:** each reply is one undo step, so Cmd+Z takes all of it back.
- **Window:** drag the bottom-right corner to resize. You can shrink the window while Claude works, but closing it stops the reply.

### If something is wrong

The dot at the top is green when ready, blue when working, and yellow when something needs you. Click it to see what to do.

| Problem | Try |
|---|---|
| "Can't reach Claude on this computer" | Run `bash ~/.figmate/app/install.sh` again. This also fixes it after you change or upgrade Node.js. |
| Still not connected | Read `~/.figmate/bridge.log`. |
| "Figmate was updated" | Close the plugin and open it again. |

## Develop

### Set up

```bash
git clone https://github.com/ordinarist/figmate.git figmate
cd figmate
npm ci --ignore-scripts
npm run build
npm start
```

Then import `dist/manifest.json` from this folder into Figma, as in step 3 above. Keep the Terminal window open while you use the plugin.

If Figmate is also installed on this Mac, stop its background service first, because both use port 3947:

```bash
launchctl bootout gui/$(id -u)/local.figmate
```

To start it again:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.figmate.plist
```

If you have never signed in to Claude on this Mac, run this once from the repository (Apple silicon):

```bash
./node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude auth login
```

### After a change

| You changed | Do this |
|---|---|
| `src/plugin` | `npm run build`, then reopen the plugin |
| `src/bridge` | Restart `npm start` |
| `src/shared` | Both |

### Check

```bash
npm run typecheck
npm test
npm run test:ui     # real UI in headless Google Chrome, with a fake Figma and a fake Claude
npm run test:live   # real Claude with a fake Figma; uses a little of your plan
```

### How it fits together

```
Figma plugin  ⇄  WebSocket on 127.0.0.1:3947  ⇄  bridge (Node.js)  ⇄  Claude Agent SDK
```

| Folder | What is in it |
|---|---|
| `src/plugin` | The plugin: `ui/` is the window, the rest reads and edits the Figma file |
| `src/bridge` | The background service: chats, AI levels, prompt, and the tools Claude can call |
| `src/shared` | The messages the two exchange |
| `scripts` | Build, install and pack |
| `test` | Tests and the fake Figma |
| `docs/superpowers` | Specs and plans, in Vietnamese |

### Release

1. Change `version` in `package.json` and run `npm install --package-lock-only`.
2. Add the changes to [CHANGELOG.md](CHANGELOG.md) (in Vietnamese) and commit.
3. Run `git tag -a vX.Y.Z -m X.Y.Z`, then `npm run pack`. The zip is written to `release/`.

Keep the `id` in `src/plugin/manifest.json` the same. Figma ties each file's saved data to it, so changing it disconnects existing chats.

## Privacy and safety

- Your messages, images, and the parts of the design Claude reads are sent to Anthropic through your own Claude account.
- Chats and images are also saved on your Mac in `~/.figmate/chats`. Deleting a chat deletes its images too.
- The bridge listens only on `127.0.0.1` and refuses connections without a secret code. The code is different on every Mac and is built into `dist/`, so never share that folder.
- Claude gets Figma tools only. It cannot run shell commands or read files on your Mac.

## License

[MIT](LICENSE), for the code in this repository. The Claude Agent SDK it depends on is not MIT and has [Anthropic's own terms](https://code.claude.com/docs/en/legal-and-compliance). Read them before you offer Figmate to other people as a product.

Figmate is not affiliated with Figma or Anthropic.
