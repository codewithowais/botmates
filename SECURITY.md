# Security

BotMates runs agents that can read and change files on your computer, so please report problems privately: open a draft security advisory under the "Security" tab of this repository, not a public issue.

What BotMates is meant to guarantee:

- The server listens on 127.0.0.1 only, refuses requests from other websites, and needs the private key in `data/key` or a cookie made with it. The cookie is not the key; only its hash is kept, in `data/tickets.json`.
- The Mac app gives the key only to a server that has proved that it already knows it.
- Keys for other AI services are in `data/connections.json`, readable only by your user. The page never gets them back, and each is sent only to its own address.
- Files shown in the app come only from the project, its task copies and its proof folder.
- Pages made by agents run in a sandbox without internet and without access to BotMates.
- A project's own hooks, permissions and tool servers are used only after you allowed them. Its Git settings cannot start programs in BotMates.
- Agents ask before they act, following the permission setting of the chat and your Claude Code rules.
