<p align="center"><img src="docs/bots.png" alt="Eight BotMates robots" width="640"></p>
<h1 align="center">BotMates</h1>
<p align="center">Your own team of AI agents, on your computer.</p>
<p align="center"><a href="https://github.com/codewithowais/botmates/actions/workflows/test.yml"><img src="https://github.com/codewithowais/botmates/actions/workflows/test.yml/badge.svg" alt="Tests"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a> <img src="https://img.shields.io/badge/node-22%2B-2cc98a" alt="Node 22 or newer"> <img src="https://img.shields.io/badge/macOS-tested-6f80ff" alt="Tested on macOS"></p>

Give one request. A product owner, an architect, engineers, a reviewer and a tester plan it, build it, check it and hand it to you. Claude Code does the work in the background, with the Claude plan you already have.

![A request goes through the team](docs/demo.gif)

## What it does

- **A team for each project.** Pick from 17 ready experts, or let Claude read the project and suggest a team that knows its field.
- **One request, the whole process.** The manager passes the work along. You approve the plan and see live who is doing what.
- **Robots that show the state.** They read while they work, look up when they need you, smile when they are done and sleep until it is their turn. Choose a body and a colour for each one.
- **Several tasks at once.** Each task works in its own copy. Your project changes only when you press "Add to project", and you can undo it.
- **Workflows.** Save the steps you repeat, who does each one, and where the team must ask you first.
- **Schedules.** Work that starts by itself: every day, on weekdays or once a week.
- **Talk to any agent.** Type `@` to name an agent and `/` to use a skill. Paste, drop or choose files and screenshots.
- **Rich answers.** Check lists, charts, before and after pictures, coloured changes and small working pages.
- **Search with ⌘K** across projects, agents, tasks and past Claude Code chats.
- **Usage** by day and project, and a model choice for each chat or task.
- **Same chats as Claude Code.** Continue here what you began in Terminal, and the other way round.
- **Yours.** The server listens only on your computer. Your chats and project list stay in the `data/` folder; what agents work on goes to Anthropic, as with Claude Code itself.

![A saved workflow with five steps](docs/workflows.png)

## Start

You need macOS, Node 22 or newer, and [Claude Code](https://claude.com/claude-code), signed in.

```bash
git clone https://github.com/codewithowais/botmates.git
cd botmates
npm install
npm start
```

Then open the link it shows. The link holds a private key, so nobody else on the computer can use your BotMates. Your browser remembers it.

For a Mac app, run `npm run app` (needs Apple's command line tools). It builds **BotMates.app** and puts it in the Applications folder of your home folder. Closing its window keeps the work going; quitting asks first when agents are working.

The server also starts on other systems with Node 22, but only macOS is tested.

## How it works

- **Project page**: one box for new work, the tasks, and the team with what each agent does now or did last. Work that agents did in Claude Code itself is shown too. Open an agent to see its reports and every step.
- **Work**: open a task to see its six steps (Plan, Design, Build, Review, Test, Final check), the latest actions, and any question for you. You can write to an agent there; press a step to open that agent's chat. "All work" shows all projects.
- **Workflows** start a normal task whose text spells out your steps, so you can follow and stop it like any other.
- **Schedules** start normal tasks while BotMates is open. A time that passed while it was closed starts once, when you open it again.
- **Added files** are kept in `data/`, beside the project, not in it.
- **Usage** is Claude Code's own count. The price is an estimate at API prices, not a bill.
- **Several tasks at once**: each new task gets its own copy of the project, so tasks cannot disturb each other. Three work at the same time and more wait in line (`BOTMATES_TASKS` changes the number). Your project changes only with "Add to project", which can be undone. If two tasks changed the same lines, nothing is overwritten and the team can solve it.
- **After a stop or restart** a task shows where it stopped, and "Continue" goes on from there.
- **Sleep**: the Mac stays awake while a team works, as long as the lid is open. For work that must go on with the lid closed, choose "In Claude's cloud" for a new task. Claude Code starts it in Terminal and may first ask if you trust the folder. It sends the project's code and Git history to Anthropic; files Git does not know yet stay here, so commit `.claude/agents` if the cloud should use your team. The board shows the link. "Bring it back" loads the finished chat and its changed files into the task's own copy, also when the project is not on GitHub; then look at the changes and press "Add to project".
- **Connection**: BotMates runs the Claude Code installed on this Mac, with its login, and finds it again after an update. If the internet goes, the chat says so and tries again by itself. If Claude Code or BotMates stops in the middle, the chat is saved and shows Continue.
- **Notifications**: "This Mac" under Settings shows whether macOS allows them and can send a test.
- **Updating the app**: `npm run app` replaces BotMates.app in one step, and leaves it alone when nothing in it changed, so macOS keeps its permissions.
- **Phone**: "Continue on phone or in Terminal" in a chat's menu can share it with the Claude app through Claude Code's Remote Control. The Mac must stay awake. An organization can switch this off; BotMates then says so.
- **Answers** can hold check lists, numbers, charts, steps, choices you can press, before and after pictures, drawings and coloured changes.
- **Artifacts** are pages, tools and documents that agents make. They open beside the chat, without internet and without access to BotMates.
- **This Mac**: an agent can see the screen and use the mouse and keyboard when a task needs a real app. It asks once in each chat, one chat at a time. Before every step BotMates checks that the same window is still in front and that you have not moved the mouse; otherwise it does nothing and looks again. "Test mouse and keyboard" tries it on a window of its own. macOS must allow BotMates under Screen Recording and Accessibility; after building the app again, macOS may ask once more.
- **Agents** are the files in each project's `.claude/agents/`. BotMates and Claude Code use the same ones.
- **Manager** is the main Claude Code session of a project. It can give work to the other agents and run project skills.
- **Team process**: give the manager one request. It passes the work through the team, asks you to approve the plan, and shows who is working at the top of the chat.
- **Each agent's own chat** also shows what it does for the manager. Write there at any time: the manager passes it to that agent, so its memory and its work stay in one place.
- **Auto: keep working** lets Claude Code's auto mode check each step, so agents stop only for real decisions such as approving the plan.
- **One chat, two places**: past Claude Code chats go on here in the same chat. "Continue in Claude Code" takes a chat back to Terminal. A chat that is open in both places is not written to until you choose what to do.
- **Add agents** has 17 experts, such as backend, database, queue, AI, DevOps and security. "Suggest a team" reads the project and picks the right ones with knowledge of its field.
- **How teams work** is in `server/standards.js` and applies to every project: engineers check every use of what they change and touch only what is needed, QA runs the tests that fit the change and adds screenshots, and product checks the result and QA's proof at the end.
- **Limits**: after each message from you, agents can be started at most 25 times, and one agent cannot repeat the very same step more than 8 times without changing a file. If it keeps trying, BotMates stops the chat and says so. After 15 silent minutes you get a note. The numbers are `LIMITS` in `server/runner.js`.
- **Permission slips** come one at a time. "Allow and switch to Auto" stops the questions for ordinary steps in that chat.
- After an update, start BotMates again. An open page then loads the new version by itself.
- **Groups**: "Group projects" under Settings sorts projects into groups such as Office and Personal.
- **Profile and skills**, in an agent's menu, shows an agent's skills, instructions and lessons. Edit them, or describe the change and check the draft before saving.
- **All past chats**, under Settings, lists every Claude Code chat on this computer, including chats whose folder is gone. **Add project** can add all known folders at once.
- **Past chats**, in a project's menu, are the Claude Code chats saved on this computer.
- **Say what went wrong**, in an agent's menu, appears when a project has a `team-feedback` skill.
- **Personal** is a private space in `data/personal/`. The assistant keeps its notes in `memory.md`.

## Safety

- The server listens on this computer only and refuses requests from other websites.
- Every request needs the private key in `data/key`. Programs you run under your own user can read that file, as they can read all your files.
- A project can bring its own hooks, permissions and tool servers. BotMates shows them and asks before it uses them, unless you already trusted the folder in Claude Code.
- "Ask me first" follows Claude Code's own rules: commands already allowed in your Claude settings run without asking.
- `data/` is not saved in Git. The copies for tasks are in `~/.botmates/copies/` and go away with "Remove task".

## Login

BotMates uses the Claude Code sign-in on this computer and is meant for your own use. To use an API key instead, start it with `BOTMATES_USE_API_KEY=1` and `ANTHROPIC_API_KEY` set. Anthropic's terms do not allow offering claude.ai login in a product for other people.

## Code

`server/` is the web server, chat runner and storage. `web/` is the screen, with no build step. `native/` is the Mac app and the computer helper. Run `npm test` for the tests. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). BotMates is an independent project and is not made or endorsed by Anthropic.
