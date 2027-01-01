# Several builders side by side

For a design whose table gives the server, or the screens, to more than one builder.

1. Files that several need (contract, types, routes, migrations) are few and belong to one named builder. Where nobody can begin without them, that one writes them first, with no name in brackets. Only when they bring new rights, or what keeps customers apart, they are reviewed on their own, while the others are already building. What the review finds goes at once to every builder it concerns.
2. All rows of the table in one message, the same agent as often as needed. Each description begins with the part in brackets: "[Orders] the server". Each builder changes only its own files and reports what must change elsewhere. BotMates refuses a file that another agent at work has written, and only notices it when a command writes over one.
3. One builder joins the parts, does what the reports ask for in shared files, and tries every screen with the real server.
4. One review of the whole, "[all]", and one test of the whole, shared by two testers: "[all: server]" (data, rights, long checks) and "[all: screens]" (in the browser); without screens one "[all]" is enough. Where two parts of the server each need ten minutes of trying or more, its half is shared too, and the names then hold every part of the table: "[Orders, Database, Screens: server]", who also runs the long checks, and "[Stock: server]". They all start at the same time, with descriptions that begin like this. No review of single parts. Then one round of repairs, each finding to the builder whose file it is, and the same reviewer and testers look again, each with a message that begins with the same words as before.

BotMates counts by these names: each part needs a look at it, or at everything, after its last change. Only both halves together are a test, also after a repair.
