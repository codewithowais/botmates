### New in 0.10

**Please update.** This version closes security holes that 0.9.1 and older have.

- **What an agent leaves in a task can no longer reach past it.** BotMates looks at the changes of a task with Git, outside Claude Code's sandbox. An agent that was tricked, for example by a text it read, could have used that to run a program or to change files in another folder. Now each task has a Git folder that only BotMates writes. Tasks you already have are taken over by themselves. We know of nobody who was harmed by this.
- **Say what was missed.** When you find a mistake the team let through, press "Something was missed" and write what. BotMates proposes a short rule, you change or keep it, and the right agents get it before their next work.
- **Pictures while the sandbox stays on.** QA can take screenshots of plain web pages without switching Claude Code's sandbox off. An app with a server of its own cannot be shown this way yet.
- **Clearer when something is wrong:** with Codex, another model or an API key, BotMates now says what happened and what to do.
- **More honest:** a task you stopped no longer says "Finished", and a result without pictures says so.
- **Text from GitHub** (issues, comments, logs) can no longer pass for a note of the system.
- **Tried in a real browser on Mac, Windows and Linux** before every release: a project, a task, a question, adding the work, undoing it, settings and the phone size.

**Choose your file**

| System | File |
| --- | --- |
| Mac with Apple silicon (M1 and newer) | `BotMates-mac-apple-silicon.dmg` |
| Mac with Intel | `BotMates-mac-intel.dmg` |
| Windows 10 and 11 | `BotMates-windows-x64.exe` |
| Ubuntu, Debian, Mint | `BotMates-linux-….deb` |
| Other Linux | `BotMates-linux-….AppImage` |

**The first start needs the internet.** BotMates gets Claude's agent kit from npm then, because it belongs to Anthropic and may not be inside this download.

**Your system will warn you**, because these files are not signed with a paid certificate yet.
- Mac: open it once, then go to System Settings, Privacy & Security, and press "Open Anyway".
- Windows: press "More info", then "Run anyway".

`SHA256SUMS.txt` holds the checksum of every file.
