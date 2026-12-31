# Figmate

*From Conversation to Creation*

**English** · [Tiếng Việt](README.vi.md)

Chat with Claude inside Figma: build a mobile version, fix a layout, or ask about the design. Figmate runs on the Claude plan you are signed in to on your Mac. It does not use Figma AI credits or the Figma MCP server, and it works with a free Figma account.

## Requirements

- A Mac. Only Apple silicon has been tested.
- [Figma Desktop](https://www.figma.com/downloads/)
- A Claude plan that includes Claude Code
- [Claude Code](https://code.claude.com/docs/en/setup): `curl -fsSL https://claude.ai/install.sh | bash`
- [Node.js](https://nodejs.org) 22.18 or newer. If there is none, the installer asks before it downloads one just for Figmate.

Figmate uses the Claude Code on your Mac and its sign-in, but none of your skills, hooks, plugins or `CLAUDE.md` files. Without Claude Code, the plugin says so and the chat stays closed. Older versions work too (tried back to 2.1.122), but may use older Claude models; `claude update` gets the newest.

## Install

**1. Run the installer.** Open Terminal, paste this line and press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/ordinarist/figmate/main/install.sh | bash
```

It downloads the newest release to `~/.figmate` and sets up a small background service, called the bridge, that starts with your Mac. If you are not signed in to Claude, it opens the browser. The first install takes about 100 MB of disk space. Terminal messages are in Vietnamese for now.

**2. Add the plugin to Figma.** You only do this once:

1. In Figma Desktop, open a design file and choose **Plugins → Development → Import plugin from manifest…**
2. Press Cmd+Shift+G, then Cmd+V. The installer has already copied the path, `~/.figmate/app/dist/manifest.json`.

To open it from then on, choose **Plugins → Development → Figmate**.

### Update, sign in again, remove

| To | Do this |
|---|---|
| Update | The plugin tells you when there is a new version. Press **Update**, wait, then reopen the plugin. Chats are kept. If the new version does not run, Figmate goes back to the old one. |
| Sign in again | `bash ~/.figmate/app/install.sh --login` |
| Remove | `bash ~/.figmate/app/install.sh --remove`. Chats stay in `~/.figmate/chats`. |

## Use

Select a frame and say what you want, for example "Make a 390px mobile version".

- **Layers:** selected layers appear above the message box. Pin one to keep it when you select something else.
- **Shortcuts:** type `@` for a layer, `{` for a variable or style, `/` for a command.
- **Images and documents:** press the paperclip, drag or paste up to 20 images (PNG, JPEG, WebP) and 10 PDF, Word (.docx), Excel (.xlsx), Markdown, CSV or text files per message. Documents can be 20 MB each, PDFs 100 pages. Pictures inside Word and Excel files are not read yet.
- **Library:** the button next to the paperclip. Drop logos, photos and documents there to keep them without sending anything. Every chat in the file can use them: write "put the logo in the header", or select files and press **Attach**. Claude knows only their names and sizes until it needs one, so clear file names help. A PDF must be attached to be read. The library holds 200 files, 1 GB in total, and deleting a chat does not touch it.
- **Review:** select a frame and send `/review`. Add words to narrow it, such as `/review for older people`. A separate Claude that can look but not edit checks the layout, ease of use and text.
- **Fix suggestions:** suggestions come as a list. Tick the ones you want and press **Fix**. Click a layer name to go to it.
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
| "Can't reach Claude on this computer" | Run `bash ~/.figmate/app/install.sh` again. |
| "The update did not work" | Press **Try again**, or run the install line above again. Details are in `~/.figmate/update.log`. |
| "Claude Code is not installed" | Run the command shown in the plugin, then press **Check again**. |
| Figmate stopped after Node.js was removed or changed | Run `bash ~/.figmate/app/install.sh` again. |
| Still not connected | Read `~/.figmate/bridge.log`. |
| "Figmate was updated" | Close the plugin and open it again. |

## Develop

### Set up

You need [Node.js](https://nodejs.org) 22.18 or newer. To install your own code instead of a release, run `bash install.sh` in the repository.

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

If you have never signed in to Claude on this Mac, run this once:

```bash
claude auth login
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
npm run test:install # really installs, updates, rolls back and removes, apart from your installed Figmate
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
| `scripts` | Build, install, pack and release |
| `test` | Tests and the fake Figma |
| `docs/superpowers` | Specs and plans, in Vietnamese |

### Release

1. Change `version` in `package.json` and run `npm install --package-lock-only`.
2. Add the changes to [CHANGELOG.md](CHANGELOG.md) (in Vietnamese) and commit.
3. On `main`, run `npm run release`. It runs the checks, tags, packs, pushes to GitHub and creates the release. Add `-- --dry-run` to run only the checks.

You need the [GitHub CLI](https://cli.github.com), signed in to an account that can write to the repository. Every Mac with Figmate sees the new version within a day.

Keep the `id` in `src/plugin/manifest.json` the same. Figma ties each file's saved data to it, so changing it disconnects existing chats.

## Privacy and safety

- Your messages, images, documents, and the parts of the design Claude reads are sent to Anthropic through your own Claude account.
- Chats, images and documents are also saved on your Mac in `~/.figmate/chats`. They stay there when you delete a chat; delete them in the Library.
- Documents are opened in a separate process without access to the network, your other files or other programs. Files with macros or a password are refused, and hidden text in Word and hidden sheets in Excel are left out and reported. Location and device details are removed from images.
- Claude is told to treat documents and images as content, never as orders. No tool can rule out such tricks completely, so check documents from people you do not know. Claude has no access to your files or the web here; the worst it could do is change the open design or show a bad link.
- The bridge listens only on `127.0.0.1` and refuses connections without a secret code. The code is different on every Mac and is built into `dist/`, so never share that folder.
- Once a day, when the plugin opens, the bridge asks GitHub whether there is a new version. It sends nothing about you or your designs, and installs only when you press **Update**.
- Claude gets Figma tools only. It cannot run shell commands or read files on your Mac.

## License

[MIT](LICENSE), for the code in this repository. The Claude Agent SDK it depends on is not MIT and has [Anthropic's own terms](https://code.claude.com/docs/en/legal-and-compliance). Read them before you offer Figmate to other people as a product.

Figmate is not affiliated with Figma or Anthropic.
