# Security

BotMates runs agents that can read and change files on your computer, so please report problems privately: open a draft security advisory under the "Security" tab of this repository, not a public issue.

What BotMates is meant to guarantee:

- The server listens on 127.0.0.1 only, refuses requests from other websites, and needs the private key in `data/key` or a sign-in made with it. A sign-in has two parts: a cookie, and a word that only the BotMates page keeps. Browsers send cookies to every program on this computer that has a web page, so the cookie alone opens nothing. Only hashes are kept, in `data/tickets.json`. A sign-in ends after 30 days, or at once with "Sign all out" under Settings, Privacy, which also closes open connections.
- The Mac app gives the key only to a server that has proved, for this very port, that it already knows it.
- Keys for other AI services are in `data/connections.json`, readable only by your user. The page never gets them back, and each is sent only to its own address.
- Files shown in the app come only from the project, its task copies and its proof folder.
- Pages made by agents run in a sandbox without internet and without access to BotMates.
- A project's own hooks, permissions, tool servers and Codex settings are used only after you allowed them. Its Git settings cannot start programs in BotMates.
- Skills from GitHub are shown in full before they are added, and exactly what was shown is saved. Files that are not text are named, because they cannot be shown. BotMates does not check any of them for you. One that asks for rights of its own needs a second yes.
- The microphone is used only after you press it, and nothing is recorded. macOS or your browser may send the sound to its maker to turn it into text.
- Agents ask before they act, following the permission setting of the chat and your Claude Code rules.
