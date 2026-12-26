# Security

BotMates runs agents that can read and change files on your computer, so please report problems privately: open a draft security advisory under the "Security" tab of this repository, not a public issue.

What BotMates is meant to guarantee:

- The server listens on 127.0.0.1 only refuses requests from other websites, and needs the private key in `data/key`.
- Files shown in the app come only from the project, its task copies and its proof folder.
- Pages made by agents run in a sandbox without internet and without access to BotMates.
- A project's own hooks, permissions and tool servers are used only after you allowed them. Its Git settings cannot start programs in BotMates.
- Agents ask before they act, following the permission setting of the chat and your Claude Code rules.
