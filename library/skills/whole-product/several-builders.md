# Several builders of one role

Only for really large work: four or more separate parts, each worth about ten minutes of building or more. Smaller work divided like this takes longer and costs more, because every part has to be explained, looked at and joined.

## The design

The architect divides the work into modules by what people do, from the data to the screen where one builder can do both. For each module: its own files, what it gives and needs, and one section with all its builder has to know. Shared files (contract, types, design parts, routes, migrations) are few, and one named builder writes them first. A migration carries date and time in its name where the project's tool allows it, so two never get the same number.

## The work

1. The shared files, by their one builder, with no name in brackets. Only when they bring new rights, or what keeps customers apart, they are reviewed on their own, while the modules are already being built. What the review finds goes at once to every builder it concerns.
2. All modules in one message, the same agent as often as needed. Each description begins with the module in brackets: "[Orders] the screens". Each builder changes only the files of its module and reports what must change elsewhere. BotMates refuses a file that another agent at work has written, and only notices it when a command writes over one.
3. One builder joins the parts, does what the reports ask for in shared files, and tries every screen with the real server.
4. One review of the whole, "[all]", and one test of the whole, shared by two testers: "[all: server]" (data, rights, long checks) and "[all: screens]" (in the browser); without screens one "[all]" is enough. They all start at the same time, with descriptions that begin like this. No review of single modules. Then one round of repairs, each finding to the builder whose file it is, and the same reviewer and testers look again, each with a message that begins with the same words as before.

BotMates counts by these names: each module needs a look at it, or at everything, after its last change. Only both halves together are a test, also after a repair.
