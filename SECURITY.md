# Security

BotMates runs agents that can read and change files on your computer, so please report problems privately: open a draft security advisory under the "Security" tab of this repository, not a public issue.

What BotMates is meant to guarantee:

- The server listens on 127.0.0.1 only and refuses requests from other websites.
- Files shown in the app come only from the project, its task copies and its proof folder.
- Pages made by agents run in a sandbox without internet and without access to BotMates.
- Agents ask before they act, following the permission setting of the chat and your Claude Code rules.
