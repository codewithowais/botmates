### New in 0.12

**Please update.** This version fixes a fault in which adding a task could replace your files, see the first point.

- **Files your project ignores are safe.** If a task changed `.gitignore`, "Add to project" could replace or delete an ignored file of yours, such as `.env`, without a word. Now BotMates tells you about the clash and leaves your file alone. It does not show the text of such a file to the team either.
- **Changes no longer stay hidden.** Changes to files that Git was told to skip are now shown and added like all others.
- **Link projects that belong together,** such as a web page, its API and a shared library. One request can change all of them, each in its own copy, and you add the result to all of them or to none. This is new: "Try it", pull requests and the cloud do not work for linked projects yet.
- **Big projects open their changes sooner.** The first count of changes took 0.17 instead of 5.3 seconds in our test with 20,000 files.
- **Leave a chat while an answer is written** without an error on the page.

**Still on 0.9.1 or older?** 0.10 also closed security holes that those versions have.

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
