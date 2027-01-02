<p align="center"><img src="docs/bots.png" alt="Eight small, colourful BotMates characters" width="720"></p>
<h1 align="center">BotMates</h1>
<p align="center"><b>Your own team of AI coding agents, right on your computer.</b><br>A free, open-source desktop app for Mac, Windows and Linux. Works with Claude Code, Codex, API keys and local models.</p>
<p align="center"><a href="https://github.com/codewithowais/botmates/actions/workflows/test.yml"><img src="https://github.com/codewithowais/botmates/actions/workflows/test.yml/badge.svg" alt="Tests"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a> <img src="https://img.shields.io/badge/Mac%20%C2%B7%20Windows%20%C2%B7%20Linux-6f80ff" alt="Mac, Windows and Linux"></p>
<p align="center"><a href="https://codewithowais.github.io/botmates/"><b>Website</b></a> &nbsp; <a href="https://codewithowais.github.io/botmates/#download"><b>Download</b></a> &nbsp; <a href="https://codewithowais.github.io/botmates/#studio"><b>Play with the apps</b></a></p>

Give one request. A product owner, an architect, engineers, a reviewer and a tester plan it, build it, check it and hand it to you with screenshots. The work runs in the background with the AI you already have. BotMates is local first: a GUI for Claude Code with multi-agent teamwork, and several tasks in parallel, each in its own copy of your project.

![A desktop with BotMates, the island at the top and the dock at the side](docs/desktop.webp)

## Download

| Your computer | File |
| --- | --- |
| Mac with Apple silicon (M1 and newer) | [BotMates-mac-apple-silicon.dmg](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-mac-apple-silicon.dmg) |
| Mac with Intel | [BotMates-mac-intel.dmg](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-mac-intel.dmg) |
| Windows 10 and 11 | [BotMates-windows-x64.exe](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-windows-x64.exe) |
| Ubuntu, Debian, Mint | [.deb](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-linux-amd64.deb), [.deb for ARM](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-linux-arm64.deb) |
| Other Linux | [AppImage](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-linux-x86_64.AppImage), [AppImage for ARM](https://github.com/codewithowais/botmates/releases/latest/download/BotMates-linux-arm64.AppImage) |

The first start needs the internet once: Claude's agent kit belongs to Anthropic, so BotMates gets it from npm instead of carrying it inside. If Claude Code is not on your computer, that comes along too, and the first page helps you to sign in.

**Your system will warn you**, because the files are not signed with a paid certificate yet. Mac: open BotMates once, then System Settings, Privacy & Security, "Open Anyway". Windows: "More info", then "Run anyway". Every file is built [in public on GitHub](.github/workflows/release.yml), and `SHA256SUMS.txt` on the release page lets you check it.

## See it work

A request goes through the team, and QA shows its screenshots:

![A request goes through the team, and QA shows its screenshots](docs/demo.gif)

## Why a team, and not one long chat

- **The same process every time.** Plan, design, build, review, test, final check. The rules are the same for each project and agent, so your app stays consistent.
- **Small changes take a short way.** One expert builds. Money, sign-in, saved data and larger work get the full way. On both, review and test run side by side, so you wait less.
- **Finished means tested, with proof.** QA uses the changed screen in a real browser: it writes, clicks and loads the page again. Its screenshots are on the task, and a product check compares them with your request.
- **Tokens go where they count.** Only the agents and tests that a change needs. Each agent keeps its own memory, work that goes in circles is stopped, and you see the use of each project. A big task with every expert can still use more than one quick answer.
- **Nobody approves their own work.** One agent writes the code, another reads each changed line.
- **Nothing gets mixed up.** Each task works in its own copy of the project. Your files change only when you press "Add to project", and you can undo it.

QA's proof lies on the finished task, before you add anything to your project:

![A finished task with two screenshots from QA and its six steps](docs/proof.webp)

Not sure yet? Open the changed app from the task's own copy with "Try it", or press a changed line, write a note, and send your notes to the team:

![A note on a changed line](docs/notes.webp)

From an empty folder to a working app, only with the buttons in BotMates, about 28 minutes of work for the first version:

![Clinic Desk, an appointment book made by a team in BotMates](docs/clinic.webp)

One page for each project, with the work and the team:

![The project page: a task that asks something, its steps, and the team](docs/board.webp)

## Use the AI you already have

| What you have | What you need | How it works |
| --- | --- | --- |
| Claude plan | [Claude Code](https://claude.com/claude-code), signed in | The whole team. Tested the most. |
| ChatGPT plan | [Codex](https://github.com/openai/codex), signed in | Codex works alone on a chat or task, in its own sandbox. New. |
| Models on your computer | Ollama or LM Studio | The whole team, free, and the code stays on the computer. Experimental. |
| Nothing at all | Kilo, which has a dozen free models without an account | The whole team, free within an hourly limit. Some models learn from what you send, so do not use them for private code. Experimental. |
| A free API key | Command Code, Google Gemini, OpenRouter, Z.ai Flash, NVIDIA, Cloudflare or SambaNova | The whole team, free within the limits of each service, which the app shows. Some learn from what you send, so do not use them for private code. Experimental. |
| API key | Anthropic, OpenRouter, OpenCode, DeepSeek, Z.ai, Kimi, Groq, Mistral, Cerebras, xAI, Hugging Face, Together AI, Fireworks AI, or any service that speaks the Anthropic or the OpenAI format | The whole team, paid by use. Models other than Claude are experimental. |

Open **Models** on the left to connect one, then choose it for a chat, a task or a single agent. *Experimental* means that Claude Code runs the team while another model does the thinking. Anthropic does not support that, and small models can fail at long tasks. Keys stay in a private file on your computer.

## What else it does

- **Build a whole product, or take one to the end.** Say what it should be, in an empty folder or in a project you have. One request is enough: the team looks first, makes a plan in steps, and does it all to the end. Or you read the plan and say yes first. Each step is built, reviewed and tested as a task of its own, and a step that is not finished does not count. At the end the team uses the whole product with fresh eyes and adds what is missing. You can set a limit in dollars, pause, and undo each step. When it does it all by itself, what needs your permission waits one minute for you; then the answer is no.
- **Make your own agents.** Choose a body, one of 18 colours or your own, something to wear, a job and a model. A new project comes with a team that fits its files: screens bring a frontend engineer, an API brings a backend engineer, a command line tool gets neither. Or add some of the 18 ready experts, or let the app read the project and suggest a team that knows its field. When the project grows, its page offers the expert it lacks; you decide.

  ![Making a new agent](docs/new-agent.webp)
- **Bots that show what is going on.** They think, type, read and test, raise a hand when they need you, and fall asleep when nothing happens. Choose Calm under Appearance to switch all movement off.

  ![Eight bots: reading, writing code, looking closely, trying it on a phone, thinking, asking, sorry and finished](docs/moods.webp)
- **App Studio.** One sentence becomes a small app, game or tool that opens beside the chat. Or begin with one of eight finished apps: a budget, an invoice maker, a habit tracker, a focus garden, a colour lab, a bill splitter and two games. They work at once, remember your data, and change when you ask. Earlier versions are kept.

  ![The App Studio with finished apps](docs/studio.webp)
  ![A budget app beside its chat](docs/studio-app.webp)
- **On your phone.** Switch it on under Settings, Phone, and scan a QR code: see what the team does, answer its questions, write to a task or begin one. It works in your own Wi-Fi, or from anywhere over your own Tailscale network. BotMates needs no account and no server of its own for it.

- **Dashboard.** Ask for a number, a chart or a list. An agent looks it up in the project and keeps the card there. Pin cards from any chat, add notes, and drag them into order.

  ![The dashboard with charts, numbers and a note](docs/dashboard.webp)
- **63 apps to connect.** Slack, GitHub, Notion, Linear, Jira, Figma, Canva, Stripe, Supabase, Vercel, Sentry and more. You sign in on the service's own page; BotMates never sees the password.

  ![Apps in the marketplace](docs/apps.webp)
- **Skills and agents** from the marketplace, with one press, or paste a link to a skill on GitHub. You read it before it is added.
- **Library.** Every page, picture and document your agents made, in one place.
- **Your plan at a glance.** A ring shows how much of your Claude plan is left, and when it is full again.
- **Speak instead of typing**, also in Urdu, and have answers read aloud.
- **Island and dock.** An island at the top of the screen, around the notch on a Mac, shows who works and who needs an answer. A small dock at the side opens any chat. Put the dock on either side, or switch each off, under Settings.

  ![The island opens when the pointer comes near](docs/island.gif)
- **Check-ins.** BotMates reminds you of questions and finished work that wait. If you like, your assistant writes first each day.
- **Your look.** Light or dark, eight colours, text size, font, backgrounds or your own picture, and lively or calm movement.
- **Workflows.** Save the steps you repeat, who does each one, and where the team must ask you first.
- **Schedules.** Work that starts by itself: every hour, every day, on weekdays, once a week, or only when you press it. The history shows every run.
- **Messages in line.** Write the next requests while the team works. They wait under the message box and go out one after another; change, move or remove them until then.
- **Continue all.** When several tasks stopped in the middle, one button takes them all up again, as many at once as there is room for.
- **Your own work is safe.** Adding a task is all or nothing, also when the computer goes off in the middle. Undo takes out exactly what the task brought and keeps what you wrote since.
- **Several tasks from one list.** Paste a list under More options, "Several tasks": each line becomes a task of its own, up to 20. They work at the same time, or one after the other: then the next one begins when you have added the work of the one before. A waiting task can be put first.
- **Needs you.** At the top of "All work" is one list of everything that waits for you in all projects: questions, requests for a yes, stopped and finished tasks, product plans. Go through it with J, K, Enter and L, put a row aside for later, and mark a task as urgent so that it stands and starts first.
- **Issues become tasks.** Bring in open issues from GitHub, read them first, and start a task for each. A pull request from it says which issue it closes.
- **A report of a task** as one page for a client or your boss: the request, the steps, QA's pictures and the changes. You see it first. Paths of your computer and the keys BotMates recognises are taken out.
- **Search inside chats.** Search also finds words in your chats and opens them at that place.
- **Begin with nothing.** BotMates makes the folder, asks what you want to build, and suggests the team for it.
- **Pull requests and checks.** Open a pull request from a finished task. It holds only the changes of that task, never your other unsaved work, and nothing is sent before you press the button. The checks and comments of GitHub appear on the task; one button gives them to the team, another sends the fix. If you want, switch on "Repair failed checks by itself" for one pull request: then the team gets failed checks and the fix is sent without a press each time, at most three times, and it stops with a reason when something needs you. Merging stays with you. Needs the GitHub CLI (`gh`), which keeps your sign-in.

  ![A pull request on its task, with a failed check and a button for the team](docs/pull.webp)
- **Only what is new.** After a correction, look at the changes since your last message, or at all of them. Below them stands how the last full run of the tests really ended, read by BotMates and not told by an agent.
- **Go on with a branch or a pull request.** A task can begin from a branch of your project or from an open pull request, and its work goes back there. Your open files stay as they are.
- **Check a fresh start.** BotMates copies your project as Git would give it to somebody else, installs, builds and starts it, and says what is missing.
- **Large projects begin with a map.** The team is told at once where things are and which files many others depend on.
- **Point at it.** Open the app of a task, press the thing that should be different, and write what you want there. The team gets the exact place.
- **Your chats stay.** BotMates copies them once a day, so you can read them also after Claude Code has deleted its own. If you name a folder, for example on another disk, the daily backup and every chat as a text go there too.
- **One stuck step stops nothing else.** In a whole product the team builds on with what does not need it, and comes back to it at the end.
- **Nothing you asked for is forgotten.** The plan of a whole product lists each thing in your request with the step that builds it. A plan that leaves one out goes back to the team.
- **Go back.** Set the files of a task back to before any of your last 30 messages, and undo that if you change your mind.
- **New chat from here.** Press it on any message or answer: a new chat goes on from that place and knows nothing of what came later, and the old one stays as it is. From a task it is a task of its own, with the files of that moment where BotMates kept them.
- **A limit in dollars** for one task or one day. The team finishes its step, stops and asks you. The price is an estimate, so it can go a little over.
- **Updates inside the app.** The downloaded app looks for a new version once a day and tells you. You decide when to install it, and it never restarts while an agent works. From 0.29 on, the Mac and Windows apps usually download only what changed: 1 to 2 MB instead of 28. On a Mac and with the AppImage the old version comes back by itself if the new one does not start. Version 0.5.0 and older cannot do this yet: download the next version once.
- **Backup** of what you made in one file, without keys and sign-ins. Restore only the parts you choose, and read each lesson of your agents before it comes back.
- **Your notes are kept twice.** While BotMates is open, it puts a copy of its list of projects, chats and tasks aside every hour: the last six, and one for each of the last seven days. If the file is ever damaged, the newest good copy comes back by itself.
- **Report a problem.** Settings, Privacy shows the version, your system and the last errors as a text. You read it and copy it yourself; nothing is sent.
- **Storage** shows what BotMates keeps on your computer and makes room with one button. Chats stay, and work that is nowhere else is never offered.
- **Goes on by itself.** If your Claude plan is used up in the middle of a task, the task continues when the plan is full again, up to three times. When the internet or Claude is gone for a while, it tries again after 1, 5, 15, 30 and 60 minutes. Switch it off under Settings, General.
- **The cost of each task**, in tokens and as Claude Code's own estimate.
- **A light start** (Settings, General; on from the beginning) leaves out what a task does not need: your own plugins, skills and commands, the tools of Slack, Jira or Calendar, and the list of all other agents. The same small task with the whole team took 0.54 instead of 1.22 million tokens and 188 instead of 277 seconds in our test. Name a skill or a service in your message and it comes along. Your other settings and permission rules stay as they are.
- **A second opinion.** Let another model look at the finished work of a task: another Claude model or one of a service you connected. It only reads, says in a few lines what it found, and you choose what the team gets.
- **Review it now.** If the team left out the review or the test, or changed something after it, the task says so, with a button to make up for it.
- **Long chats stay readable.** The steps between two answers stand behind one line that opens.
- **Schedules you can see.** Each one shows a small clock that fills until its next run.
- **English and Roman Urdu.** Choose the language in Settings. Another language is one file in `web/lang/`.
- **Works with the keyboard alone**, and tells screen readers when a task is done or a question waits.
- **It asks before a project runs its own things.** Before a project's own commands, skills or plugins can run, BotMates shows them and asks. It also looks in the folders above and below the project.
- **Try it without risk.** Try it can start the app with its own empty data, and shows which databases and folders it would still share. If its port is taken by your own copy, it proposes the same command with another port for common tools.
- **Tidy up** removes finished tasks and their copies in one step.
- **Talk to any agent.** Type `@` to name an agent and `/` to use a skill. Paste, drop or choose files and screenshots.
- **Rich answers.** Check lists, charts, before and after pictures, coloured changes and small working pages.
- **Search with ⌘K** (Ctrl+K) across projects, agents, tasks and past Claude Code chats.
- **Fold the list on the left away** with ⌘B (Ctrl+B). A narrow strip of faces stays, so every project is one press away.
- **Same chats as Claude Code.** Continue here what you began in Terminal, and the other way round.
- **Yours.** The server listens only on your computer, unless you switch on your phone. Your chats and project list stay in the `data/` folder; what agents work on goes only to the AI service you choose.

![A saved workflow with five steps](docs/workflows.webp)

## Run it from the code

You need Node 22 or newer, and [Claude Code](https://claude.com/claude-code), signed in.

```bash
git clone https://github.com/codewithowais/botmates.git
cd botmates
npm install
npm start
```

Then open the link it shows. The link holds a private key, so nobody else on the computer can use your BotMates. Your browser remembers it.

For a Mac app, run `npm run app` (needs Apple's command line tools). It builds **BotMates Dev.app** and puts it in the Applications folder of your home folder, beside a downloaded BotMates, never in its place. Closing its window keeps the work going; quitting asks first when agents are working.

The app for Linux is in `desktop/`: `cd desktop`, `npm install`, `npm start`; that window runs on Windows too. The Windows download is the small app in `windows/`, built with the .NET SDK: `node windows/build.mjs <a node.exe>`, then `npm run dist:windows` in `desktop/`.

## How it works

- **Project page**: one box for new work, the tasks, and the team with what each agent does now or did last. Work that agents did in Claude Code itself is shown too. Open an agent to see its reports and every step.
- **Work**: open a task to see its six steps (Plan, Design, Build, Review, Test, Final check), the latest actions, and any question for you. You can write to an agent there; press a step to open that agent's chat. With several tasks, the top shows each one at a glance: who has it, what happens and how far it is. "All work" shows all projects.
- **Workflows** start a normal task whose text spells out your steps, so you can follow and stop it like any other.
- **Schedules** start normal tasks while BotMates is open. A time that passed while it was closed starts once, when you open it again.
- **Added files** are kept in `data/`, beside the project, not in it.
- **Usage** shows the work done in BotMates by service, and all Claude Code work on this computer. For the second only numbers are read from Claude Code's own records, and they stay on your computer. The price is an estimate at API prices for Claude only, not a bill.
- **Try it** runs one command, which you see and can change first, inside the task's copy. BotMates gives it a free port in `PORT`, waits for a page, and ends everything it started when you press Stop or close BotMates. Plain pages need no command. The app itself can still write to its usual database.
- **Easy to find your way**: areas on the left, your projects beside them with what happens right now; on a phone the areas are at the bottom.
- **Design skills for teams**: for each new product the designer picks a look of its own out of eighteen, by what the product is for, and never one that another of your projects wears. Ask for it and you see three to choose from. The team uses design skills, looks at its own pages in light, dark and on a phone, and the task says which skills were used. Lists and dashboards are still being improved.
- **Choose a model in one window**, with search and plain words about each, and change it in the middle of a chat. Lists stay up to date by themselves, and each answer says which model wrote it. Free models work too: Kilo without any key, Command Code, Gemini, OpenRouter, NVIDIA and others with your own key, or Ollama and LM Studio on your computer.
- **Fewer tokens**: tools that nobody needs and long outputs stay out, agents do not get the same rules twice, long chats are shortened in time and stay readable, and teams on small services start with only what they need.
- **Good code by habit**: agents look at how the project does it first, reuse what is there, and read a short guide to good practice before a larger change.
- **See how full a chat is**: a small ring shows how much of its memory is used and by what. You can shorten a long chat with one press, and everything in it stays readable.
- **Several tasks at once**: each new task gets its own copy of the project, so tasks cannot disturb each other. Three work at the same time and more wait in line (`BOTMATES_TASKS` changes the number). Your project changes only with "Add to project", which can be undone. If two tasks changed the same lines, nothing is overwritten and the team can solve it.
- **One request, several ways**: under "More options" two or three teams do the same request at the same time, each in its own copy and with its own approach. "Compare" puts the results side by side, with QA's pictures, and "Keep this one" adds one of them to your project. The others stay until you remove them. This uses about two or three times as much of your plan. Not for linked projects and the cloud yet.
- **Linked projects**: link projects that belong together, such as a web page, its API and a shared library. One request can change all of them, each in its own copy, and you add the result to all of them or to none. Pull requests, "Try it" and the cloud do not work for linked projects yet. A project with special sandbox settings that BotMates cannot carry over cannot be part of a linked task; give it a task of its own.
- **After a stop or restart** a task shows where it stopped, and "Continue" goes on from there.
- **Sleep**: the Mac stays awake while a team works, as long as the lid is open. If it slept in the middle of a task, the task's chat says for how long. For work that must go on with the lid closed, choose "In Claude's cloud" for a new task. Claude Code starts it in Terminal and may first ask if you trust the folder. It sends the project's code and Git history to Anthropic; files Git does not know yet stay here, so commit `.claude/agents` if the cloud should use your team. The board shows the link and a message box, so you can write to the work while it runs; the answer is on claude.ai. "Bring it back" loads the finished chat and its changed files into the task's own copy, also when the project is not on GitHub; then look at the changes and press "Add to project".
- **Connection**: BotMates runs the Claude Code installed on this Mac, with its login, and finds it again after an update. If the internet goes, the chat says so and tries again by itself. If Claude Code or BotMates stops in the middle, the chat is saved and shows Continue.
- **Notifications** under Settings lets you choose what you hear about, shows whether macOS allows them, and can send a test. "Tell me elsewhere" there also sends a short message to your phone (with the free app ntfy), to Slack, to Discord or to an address of your own when a team needs you or is done.
- **Updating the app**: `npm run app` replaces BotMates Dev.app in one step, and leaves it alone when nothing in it changed, so macOS keeps its permissions.
- **Phone**: "Continue on phone or in Terminal" in a chat's menu can share it with the Claude app through Claude Code's Remote Control. The Mac must stay awake. An organization can switch this off; BotMates then says so.
- **Answers** can hold check lists, numbers, charts, steps, choices you can press, before and after pictures, drawings and coloured changes.
- **Artifacts** are pages, tools and documents that agents make. They open beside the chat, without internet and without access to BotMates.
- **Computer use**: an agent can see the screen and use the mouse and keyboard when a task needs a real app or your browser. Your personal assistant can do it too, without a project. It asks once in each chat, one chat at a time. Before every step BotMates checks that the same window is still in front and that you have not moved the mouse; otherwise it does nothing and looks again. "Test mouse and keyboard" tries it on a window of its own. macOS must allow BotMates under Screen Recording and Accessibility; after an update macOS may ask once more. Windows needs no permission; password fields and windows with administrator rights stay yours. On Linux it is not there yet.
- **Agents** are the files in each project's `.claude/agents/`. BotMates and Claude Code use the same ones.
- **Manager** is the main Claude Code session of a project. It can give work to the other agents and run project skills.
- **Team process**: give the manager one request. It passes the work through the team, asks you to approve the plan, and shows who is working at the top of the chat.
- **Each agent's own chat** also shows what it does for the manager. Write there at any time: the manager passes it to that agent, so its memory and its work stay in one place.
- **Ask me first** means for a task: you approve the plan, then the team works in its own copy of the project without asking. It asks before anything outside of it, such as the internet. Commands run without a question only inside Claude Code's sandbox; on Windows, where BotMates does not rely on one, they still ask. What exactly is allowed stands in [SECURITY.md](SECURITY.md).
- **"Tested" is said only when it was**: QA ends its report with yes, partly or no, and the task shows "Not tested" or "Only partly tested" with a button to test it now.
- **Work without asking** lets Claude Code's auto mode check each step. You are only asked when something looks risky, or for real decisions such as approving the plan.
- **One chat, two places**: past Claude Code chats go on here in the same chat. "Continue in Claude Code" takes a chat back to Terminal. A chat that is open in both places is not written to until you choose what to do.
- **New agent** starts from one of 18 ready experts or from your own idea; you choose its look, model and skills. **Add several experts** adds more than one at once, such as backend, database, queue, AI, DevOps and security. "Suggest a team" reads the project and picks the right ones with knowledge of its field.
- **How teams work** is in `server/standards.js` and applies to every project: engineers check every use of what they change and touch only what is needed, QA runs the tests that fit the change and adds screenshots, server and screens are built at the same time, a repair begins as soon as one look has found something and changes files when the running test has ended, really large work (four or more large parts) is shared by up to four engineers at once (two on a computer with less than 12 GB of memory), also several of one role, and product checks the result and QA's proof at the end.
- **Limits**: after each message from you, agents can be started at most 25 times, and one agent cannot repeat the very same step more than 8 times without changing a file. If it keeps trying, BotMates stops the chat and says so. After 15 silent minutes you get a note. The numbers are `LIMITS` in `server/runner.js`.
- **Permission slips** come one at a time. "Allow and stop asking" stops the questions for ordinary steps in that chat.
- After an update, start BotMates again. An open page then loads the new version by itself.
- **Groups**: "Group projects" under Settings sorts projects into groups such as Office and Personal.
- **Profile and skills**, in an agent's menu, shows an agent's skills, instructions and lessons. Edit them, or describe the change and check the draft before saving.
- **All past chats**, under Settings, lists every Claude Code chat on this computer, including chats whose folder is gone. **Add project** can add all known folders at once.
- **Past chats**, in a project's menu, are the Claude Code chats saved on this computer.
- **Agents learn from what was missed.** Say it in one sentence. BotMates proposes a short rule, you change or keep it, and the right agents get it before their next work, in this project or in all.
- **What it learned**, in an agent's menu, lists its lessons to edit or remove. A lesson is a reminder and never gives an agent more rights.
- **Personal** is a private space in `data/personal/`. The assistant keeps its notes in `memory.md`.

- **Models**: a chat can change its model at any time, also to another service. Services cannot read each other's notes, so the new model is told what was said (the newest 24,000 characters) and goes on in the same chat. The list of Claude models comes from Claude Code itself, so new ones appear by themselves.
- **Codex** runs with `codex exec`. It changes files only when the chat may accept edits, and it does not use the agents of the team.

- **Pages on the left**: "More" shows all of them, and the pin keeps one on the left side.
- **App Studio** apps are single files without internet, in `data/studio/`. What an app remembers lies beside it in `saved.json`, and the last 30 versions in `versions/`. Taking one off the list keeps its folder.
- **Skills** go into `.claude/skills/` of a project, or of your home folder for all projects, so Claude Code uses them too. **Apps** are added to Claude Code in Terminal, where you also sign in to them.
- **Speaking**: in the Mac app macOS turns speech into text, on this computer when it has the language there, otherwise at Apple. In a browser, the browser does it.
- **Plan ring**: Claude Code reports the numbers. Asking for them uses nothing of the plan. It is hidden when you use an API key.
- **Check-ins** need BotMates to be open. Reminders are free; the daily message uses one short answer of your plan.

## Questions

**Can I use BotMates without a Claude subscription?** Yes, with an API key or a model on your computer. Claude Code still runs the team; the download brings it when it is missing.

**Does it run on Windows or Linux?** Yes. The tests run on Mac, Windows and Linux for every change, and each download is opened once on its own system before it is published. BotMates is used most on the Mac, so tell us what feels wrong elsewhere. These parts differ:

| | Mac | Windows | Linux |
| --- | --- | --- | --- |
| Team, studio, marketplace, schedules | yes | yes | yes |
| Island and dock | yes | yes | yes, needs X11 or XWayland |
| Agents use mouse and keyboard | yes | yes | not yet |
| Speaking to the app | yes | with Windows + H | not yet |
| Tasks in Claude's cloud | yes | not yet | yes |

**Is it a graphical interface for Claude Code?** Yes, and more: the same chats and agent files, plus the team process, separate copies for parallel tasks, QA screenshots, workflows and schedules.

## Safety

- The server listens on this computer only and refuses requests from other websites. If you switch on Settings, Phone, a second small one answers in your own network, with a page that can do only a few things. Use it only in networks you trust: what the phone sends and gets is encrypted, but the page itself comes without https.
- Every request needs the private key in `data/key`. Programs you run under your own user can read that file, as they can read all your files.
- A project can bring its own hooks, permissions and tool servers. BotMates shows them and asks before it uses them, unless you already trusted the folder in Claude Code.
- "Ask me first" follows Claude Code's own rules: commands already allowed in your Claude settings run without asking. BotMates says in plain words what a simple command does. When it is not sure, it says so and shows the whole command. Only its own command that shows what a task changed is not asked.
- Each task has a Git folder of its own that only BotMates writes. BotMates never runs Git with settings an agent has written.
- QA can take pictures of plain web pages while Claude Code's sandbox stays on. No program an agent wrote is started for that, and the page reaches nothing but itself.
- Keys for other services are in `data/connections.json`, which only your user can read. A key is sent only to the address you connected it to.
- `data/` is not saved in Git. The downloaded app keeps the same things in `~/.botmates/data/`. The copies for tasks are in `~/.botmates/copies/` and go away with "Remove task".

## Login

BotMates uses the Claude Code sign-in on this computer and is meant for your own use. To use an API key instead, add it under Models. Anthropic's terms do not allow offering claude.ai login in a product for other people.

## Code

`server/` is the web server, chat runner and storage. `web/` is the screen, with no build step. `native/` is the Mac app and the computer helper. `windows/` is the Windows app, `desktop/` the one for Linux and the installers. `site/` is the website; `npm run site` writes it to `docs/`. Run `npm test` for the tests. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

`npm test` runs all tests. `npm run browser` checks the main ways through the page in Chrome or Edge, with a stand-in team and no account. `npm run browser -- --parts 3` does the same in three browsers at once, in less than half the time, and `--only "name of a step"` runs one step. `npm run bench` measures BotMates with a small and a very large office, without using your Claude plan.

## License

[MIT](LICENSE). BotMates is an independent project and is not made or endorsed by Anthropic, OpenAI or the other services named here.
