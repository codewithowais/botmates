### New in 0.59

- **Every product gets a look of its own.** The designs of our teams were tidy and joyless, and one looked like the other; our own instructions were the cause. Now the designer picks one of eighteen complete looks, from Swiss grid and Bauhaus to ajrak and Pakistani truck art, by what the product is for, who uses it and where. Each comes with colours, letters, a detail people remember and one movement, and has to show something real, such as a lit window for each doctor who is free today.
- **The designer decides, and never the same twice.** You are no longer asked to choose. BotMates remembers which look each of your projects wears, and a new one gets another. In the report one sentence says which look it is and why. Would you like to choose yourself? Ask for looks to choose from, and you see three.
- **Pictures in the README.** A whole product gets a README with real pictures of the app, wide and on a phone, which are renewed when the screens change.

### New in 0.58

- **Check a fresh start.** Does your project also start somewhere else? BotMates copies only the files that Git would give to somebody else, then installs, builds and starts it, without AI and without cost. When something is missing, such as a file that Git ignores or a package that is not named, it says so and prepares a message for your team. You see the commands before they run. It is a check on your own computer, so it does not prove that the project works in production. The button is on the card of a finished whole product and in the menu of a project.
- **Agents of a large project begin with a map.** In a project with 150 code files or more, the team is told at the start which folders and packages there are, how they are run, where routes, screens and the database are, and which files many others depend on. BotMates makes the map from the files of the task's own copy, without AI. Small projects work as before.
- **Removing a large task no longer holds everything up.** All chats stood still while a large copy was deleted, for 4 seconds with 60,000 files and much longer on a busy computer. A copy with folders that nobody may write in could not be removed at all. Both are repaired.
- **"Do it all" no longer stands still because of a name.** When the plan had a part with a hyphen in its name, such as "Setup, database, sign-in", the whole product stopped for ever with the words "Invalid regular expression".
- **More repairs.** A project whose folder is away, for example on a disk that was pulled out, is said in words, and its tasks keep their work. A short fault of GitHub no longer ends the repair of failed checks. Of a long review on GitHub the team gets the newest notes, not the oldest. A schedule or a daily check-in that could not start is told to you. After a journey to another time zone both come at the same time of the day there.

### New in 0.57

- **The team may fetch packages from npm.** Most apps need packages, and "Do it all, to the end" stood still at the first one while you were away. Now you say it once when you start a whole product, or later on its card. The team then fetches packages by itself, only from the public npm; no other address opens, and its commands cannot read your ssh, cloud and git keys meanwhile. If you use a registry of your own, all stays as it was.
- **Agents know the newest versions.** They ask BotMates for versions, licences and install scripts of up to 60 packages in one call, without a question to you. In our trial that took 1.3 seconds for 11 packages, where two of three architects had waited more than a minute and then planned without versions.
- **Designs are seen before you choose.** Who makes the three looks for a new app now sees them in a real browser and repairs them before they come to you.
- **Agents lose less time with their tools.** We measured 5,220 tool calls of real teams. Files that an agent reads together no longer come back cut in half (that cost a second reading 254 times), a step in the browser waits longer for a slow page before it gives up (30% of the calls stopped half way), a repair waits at most 15 minutes for a running test instead of 45, and a single page such as the style page is shown without a server.
- **Stricter tests.** An amount that is saved wrongly without a word ("12 50" kept as 1,250) is now a failed test and no longer a small note, and a new screen gets a test of its main button and not only of the code behind it.

### New in 0.56

- **Go on with a branch or a pull request.** A new task can begin from an existing branch, or from an open pull request of the same repository: More options, "Start from". Your open files and what you have not committed stay as they are. The finished work is saved as a commit on a branch, never over one that is open or has moved, or sent to the pull request when you press the button. What others wrote is treated with care: in such a task BotMates asks before each command, as it does for issues. Pull requests from forks do not work yet.
- **Your answer counts at once.** When a step of a whole product waits for something that only you can start, its card now shows the command with the usual warning and the button "It runs, go on". Press it, and the step is the next one, right after the step that is being done now. A step that could not be finished can be sent on in the same way.
- **Open a changed file in your editor.** In the list of changes each file has a button for it, when VS Code, Cursor, Windsurf, VSCodium, Zed or Sublime Text is installed. It opens the copy of the task, so what you change there belongs to the task.
- **Nine repairs after a hunt for faults.** Among them: the limit in dollars of a whole product counted too little after a change of the model; a file of tests that could not even begin was taken for passed tests; a failed check in one part of a monorepo could hold a step for ever; your answer to one waiting step was not heard while another one waited too; and a repaired list of projects that was never written could leave BotMates empty at the next start.
- **No copy on a full disk.** Before a task copies your project, BotMates looks whether there is room for it, and says how much is needed. When the disk becomes full in the middle, the copy is taken away again and you read why.

### New in 0.55

- **Long checks run when there is a reason.** In a whole product, a check that takes more than five minutes runs in a step only when that step changed what it looks at; otherwise the tester names its last result and why it still holds. All ordinary tests run in every step as before, and the last step runs every long check once more. In our trial the tester of a step that changed the look alone needed about 50 minutes, most of them for checks of the server.

### New in 0.54

- **Point at what should be different.** When you try the app of a task, "Point at something" opens it with one button more. Press that button, then the thing on the page. BotMates asks what should be different there, and the team gets your words together with the exact place: the page, the thing and its size. The app itself is not pressed, and what stands in its fields stays there.

### New in 0.53

(0.53 was not published on its own. It came with 0.54.)

- **Your chats stay readable.** The words of a chat lie with Claude Code, which deletes them after a while, by default after 30 days. BotMates now keeps a copy of each chat and renews it once a day. When Claude Code has deleted a chat, you read that copy in the same place. The agent itself does not remember such a chat any more.
- **A daily copy on another disk.** Settings, Backup, "Also in a folder": BotMates writes the backup of the last seven days there, and every chat as a text that opens without BotMates. Keys that BotMates recognises are taken out. When the disk is not there, the settings say so.

### New in 0.52

- **One stuck step no longer stops a whole product.** When a product is built without you and a step cannot be finished, the team now goes on with the steps that do not need it. You see on the card which step is stuck and why. When nothing else is left to build, the team tries that step again, with everything that was built meanwhile. Only if it is still stuck does the work wait for you.
- **The plan says what each step stands on.** A step that needs the stuck one is never begun before it. Plans from before go on as they did.

### New in 0.51

- **A running test is no longer disturbed by small repairs.** When a review approved but named small things, the builder who repairs them now waits until the test has ended. Before, only repairs after a "no" waited. In our trial a tester had to run everything a second time for that, about 18 minutes.
- **Testers get the exact points.** In a whole product each tester gets the points of the step that are theirs word for word, and a condition that holds for everything goes to all of them.
- **The picture tool names the real reason.** A page of your own app that the browser cannot show, for example because it sends visitors round in a circle, was called "an address outside this app". Agents then looked in the wrong place.

### New in 0.50

- **No long speed check without a reason.** In a whole product, the check of the speed with a lot of data runs when a step changed the data structure, a query or work on many rows, and once more at the very end. In our trial it took ten to fifty minutes in several steps, also in steps that changed nothing it measures.

### New in 0.49

- **Nothing of a long request gets lost.** In a whole product each step was told only the first 3,000 characters of what you wrote. Now it gets all of it. The plan lists every separate thing you asked for, and a plan that leaves one out goes back to the team by itself. Before you agree you see the list, and which step builds what. At the end the team tries each one in the running product.
- **"The tests pass" is checked.** BotMates now reads from the computer how the last full run of the tests ended. While it has seen it fail, a step does not count as finished, whatever the agents say. You see the result under "Add to project".
- **Only what is new.** After you sent a correction, "Since my last message" shows only what changed after it.
- **A security reviewer joins by itself** when a step of a whole product that runs without you is about sign-in, rights, several customers in one system, or payments.

### New in 0.48

- **You choose the order of the steps.** In a whole product, "Change the order" moves a step that is not done yet up or down, for example the phone app to the very end. A step that the team has begun can be put off too, when nobody is working on it: its task stays, and the step begins anew when its turn comes.
- **Agents no longer wait long in one step.** What an agent has read is kept ready for five minutes. Agents that waited longer for a test paid for their whole chat again, by our estimate about 5% of the cost in our trial. Now they wait at most four minutes at a time and look in between.
- **The guards between agents miss less.** A command that began with a setting holding a path, such as LOG=/tmp/x npm test, was not recognised.

### New in 0.47

- **BotMates never works twice on the same data.** If a second one was started with the same chats and tasks, for example from the code while it was open already, it took the running tasks for broken off ones and could delete a copy that was being made. Now the second one says where the first is open, and touches nothing.
- **Your list of projects, chats and tasks is copied every hour.** Before, a damaged file brought back the state of the last start, which can be weeks ago. Now the newest good copy comes back: BotMates keeps the last six, and one for each of the last seven days.
- **Report a problem.** Errors can still be read after a restart. Settings, Privacy, "Report a problem" shows the version, your system and the last errors as a text that you read and copy yourself. Nothing is sent, and paths and the keys that BotMates recognises are taken out.
- **No Git on the computer?** A task now says so, and where to get it, before it copies anything. On Windows and after an installation you do not have to restart BotMates.
- **A release only after its tests.** GitHub publishes a version only when all tests have passed for exactly that commit.
- **Two new guides on the website:** running Claude Code agents in parallel, and using Claude Code with Ollama or LM Studio.

### New in 0.46

- **A long chat is read to its first word.** When Claude had shortened the memory of a long chat, BotMates could lose what stood before that after a restart, and could then ask for reviews and tests that were already done. Now the earlier part is found in that case too, in the chat and in the check of a phase.
- **The last word of a team always counts.** An answer that only said "the phase is complete", without any further work, was not heard, and the phase stood still. Now it goes on by itself.

### New in 0.45

- **The right expert is there when a step begins.** In a whole product that runs without you, BotMates now reads what the next step is about. A phone app brings a mobile engineer, putting it into production a DevOps engineer, and a load test a performance engineer. They join before the step starts, also in plans made with an older version. A plan that names its own experts is left as it is, and an expert you removed does not come back.

### New in 0.44

- **One missing program no longer stops a whole phase.** Only the part that needs it waits, and the team builds everything else first. With the plan you now read which programs this computer lacks, and the command for each.
- **No more waiting for the same answer.** With "do it all", a program such as npm could ask for the same address again and again, and each time a minute went by. Now the same address gets the same no at once for ten minutes.
- **Long tests run once.** A load test begins only when a small one ran without an error, one that passed is not repeated without a reason, and after a repair only what changed is timed.
- **New versions of BotMates are checked faster.** The tests on Windows run in four parts, and a version that has passed is not tested a second time.

### New in 0.43

- **New versions reach you sooner.** The browser test of BotMates now runs in three parts at the same time, with every step and check it had before.
- **A patch waits for a running test too.** When a builder puts a patch into the files while QA tests them, BotMates holds it like any other change, so nothing counts as tested that was not.
- **The website is easier to use on a phone:** its links are large enough for a finger.

### New in 0.42

- **The manager staffs the work like a real lead.** The design now ends with a table: which part, which expert, which files, what it waits for and how much there is to write. Each part gets its own builder and all start at once. The longest part is shared by two when it really can be divided, and not when only its tests take long.
- **Missing experts join by themselves in a whole product.** When the plan needs, for example, a queue or a phone expert whom the team lacks, they join from BotMates' own library. You read their names before you say yes.
- **Designs with a look of their own.** The design experts begin with one idea from your subject and one design system, show the real product on the start page, build quiet and dense work tools, and check that all screens belong together. They know what makes a page look old or machine-made, and avoid it.
- **Repairs begin as soon as the first reviewer or tester finds something.** The builders prepare while the other tests finish. BotMates holds their changes until then, so nothing counts as tested that was not.
- **Every picture is measured too.** When an agent takes a picture of your app, BotMates also names what is cut off, covered, overlapping, too pale, too small for a finger or out of sight, with its place. The builder repairs it before it reports, and not a whole round later.
- **A test that hangs is asked why.** Agents try a large test with a little data and a short limit first, and do not simply start it again.

### New in 0.41

- **Needs you: one list for all projects.** All work now begins with everything that waits for you: questions, yes or no to a command, finished work, stopped work and plans. Answer on the spot and the next one opens. Put something off until later, or mark it as urgent. On a keyboard, J and K go through the list, Enter opens, L puts off.
- **New chat from here.** Go on from any message or answer in a chat of its own that knows nothing of what came later. A task gets the files of that moment where BotMates kept them, and the old chat stays as it is.
- **Copy a chat as text,** with recognised keys left out.
- **Less work is sent back.** In a real product of nine phases, more than a third of the time went into repairs. Now a repair must close the whole rule and not only the case that was shown, and who builds says what happens twice, by two at once, half way and after an undo.
- **Builders no longer wait for long checks.** When a builder starts a long check of everything that QA runs anyway, BotMates says so once. Trial tests stay outside the project, where they slow nobody down.

### New in 0.40

- **BotMates tells you outside this computer** when a team needs you or is done: on your phone with the free app ntfy, in Slack, in Discord, or at an address of your own. Turn it on in Settings, Notifications. A message names only what happened and the project, never code or questions. After you add a place, press "Send a test": it was tried with stand-ins, not yet with the real services.
- **Second opinion.** Let another Claude model, or one of a service you connected, look at the finished work of a task. It only reads, says in a few lines what it found, and you choose what your team gets. Codex cannot do this, because it could read files outside the task.

### New in 0.39

- **Many tasks from one list.** Paste a list, and every line becomes a task of its own, up to 20. They work at the same time, or one after the other: then the next begins when you have added the one before. Any waiting task can be put first.
- **One request, two or three ways.** Not sure how something should be done? Several teams do the same request, each with its own approach. Compare the results side by side, with QA's pictures, and keep the one you like.
- **Failed checks are repaired by themselves,** if you switch it on for a pull request. The team repairs what failed on GitHub and the fix is sent without another press, at most three times. It stops and says why when a reviewer or tester has not said yes, when the same check fails in the same way again, or when the fix touches files that start programs.
- **Explain the changes.** One button on a finished task tells you in plain words, in your language, what is different now, which files it is about, and what to look at before you add it.
- **BotMates on your phone.** Switch it on under Settings, Phone, and scan the QR code with your camera. You see what every team does, answer its questions, say yes or no to a command, write to a task, begin a new one or stop one. In your own Wi-Fi, or from anywhere over your own Tailscale network. BotMates needs no account and no server of its own for it.
- **Safe by design.** It is off until you switch it on. The QR code works once and for ten minutes, everything the phone sends and gets is encrypted, and you can remove a phone at any time. A phone cannot add work to a project, change settings, allow more than one step, or see your files. The page itself comes without https, so use it at home or over Tailscale, not in a café.

- **Half a test no longer passes for a whole one.** When the manager named its two testers in its own words, such as "QA server", BotMates did not see that each looked at one half, and could finish a step although one half had not seen the last repair.
- **The hidden browser of the agents is cleared on Windows too when it is slow to let go:** BotMates tries again a few seconds later, not only at the next picture.

### New in 0.37

- **After a repair both testers look again at the same time.** In large work one tester tries the server and one the screens. After a repair the manager sometimes sent only one of them, and the other half was asked for only at the end, twice in one phase of a real product. Now BotMates says it at once.
- **A message the user cannot see fails the test.** A tester had seen that an error on a phone stood outside the visible part, and only noted it. It was repaired an hour and a half later than it could have been.
- **Review and test do not wait for a measurement.** Who builds runs only the tests of its own change and reports. Long checks of the whole are left for QA, and speed is measured once.

### New in 0.36

- **BotMates tells you how much of your Claude plan is used:** at 50%, and then at every 10%, for the session and for the week. The work goes on until the plan is used up, then it waits and goes on by itself.
- **The limit of a whole product can be changed while it is being built.** Leave it empty, and only your Claude plan is the limit.
- **A computer that slept is no silence.** After a sleep BotMates said that nothing had happened for 15 minutes and offered Stop. It could also take the last words of an agent that was still waiting for its own command as the report. Now the time asleep does not count.

### New in 0.35

- **Database, server and screens are built at the same time.** Until now the agent for the server could wait until the agent for the database had finished, also with its long checks. In one phase of a real product that was 27 minutes. Now the architect fixes what goes between the parts first, and then all three begin together.
- **What others need comes first.** Each agent writes the tables, functions and shared parts that others wait for before it starts its own long checks.

### New in 0.34

- **"Add to project" writes only what you have seen.** When the team changed files while the window was open, they went into your project without a word. Now nothing is added until you have seen the new list. The same holds for linked projects.
- **BotMates opens on a full disk too.** Until now its window showed only an error, and after an update it did not start at all.
- **Two testers for large work.** In steps of a product plan and in very large tasks, one tester tries the server while another tries the screens. Only when both say yes does it count as tested. A long check of the whole project runs once, and after a repair only what the repair touches is checked again.
- **Private data that can reach the wrong person fails the test,** also when it only takes a slip. In a real project QA had seen such a fault and only noted it. Risks that the team names to you now reach the next step of a plan as well, and those are repaired first.
- **QA can sign in as two people at once,** each in a separate browser session, for example to see that a colleague is typing.
- **QA tests a lost connection at once:** it cuts one page off from its server and connects it again, instead of stopping the server and waiting. One test may also have 60 steps instead of 40.
- **Stop works from the first moment.** While a message was still starting there was no Stop. Now the team does not get the message, and your text is back in the box.
- **Going on by itself does not give up after one try.** When a task could not start again after your plan was full, it stayed stopped without a word. Now it tries up to three more times and says why it could not go on.
- **Files you add to a new task stay there** when you look at another page, and when the task could not start.
- **Dashboard cards** can have names in Urdu, Hindi, Arabic or any other letters, and long names no longer replace each other. A card says that an agent is bringing it up to date only while one is really at it, and a full dashboard says so before an agent starts.
- **Names of agents.** Agents such as `Backend_Engineer` or `QA_Engineer` now get the rules, place and look of their role. A name with two hyphens no longer keeps the team and the search from showing. When two agents share a name, your message goes to one that is still at work.
- **Work of a removed project comes back.** When another project had taken over its folder, its tasks and chats did not come back. Now they do when you take that project off the list too and add the folder again.
- **Settings > Storage** no longer offers to remove a task's copy when that task's work is missing from your project.
- **Mac: every release from now on carries the same certificate,** or it is not published. So macOS should no longer ask for Downloads, screen and microphone after each update.
- **Smaller repairs:** descriptions of agents with quotes or over several lines are shown correctly, the list after "/" shows new skills at once, and a clock that was once ahead no longer stops the search for updates.

### New in 0.33.3

- **An agent that waits for its own long test is still at work.** BotMates took it for finished, went on too early, and no longer kept others away from its files. Now the page says "Waits for its own command", and the work goes on when the test is over.
- **Files that agents write with commands are kept for them too.** Agents write most files that way, and until now only files written with the editing tools were kept. Another agent that wants to write over one is told whose it is. Files that a command writes without naming them are not seen.
- **"GitHub answered with 403" no longer stops an update.** GitHub answers only 60 questions an hour from one internet address. When they are used up, BotMates now reads the public download page instead.
- **Mac: an update opens BotMates again.** macOS sometimes took the BotMates that had just ended for an open one and started nothing, and the old version came back. Now BotMates asks again. This helps from the next update on.
- **Mac: ready to keep its permissions.** macOS asked for Downloads, screen and microphone again after every update, because each version was sealed anew. Releases can now carry the same certificate every time. It takes effect with the first version that is signed with it, and macOS then asks one last time.
- **A finished phase is no longer sent back for nothing.** When QA said FAIL, and after the repair PASS with one part it could not test, BotMates still wrote that QA says no. And notes written by an agent at the very end made the last review and test count as out of date.
- **What this computer cannot try no longer stops "Do it all".** The team tries it once more in another way. If everything else passed and QA names what is left, the plan goes on, and its page lists what you should try yourself.
- **QA can press shortcuts,** such as Ctrl+K, "?" or single letters. Until now it could only press keys like Enter and Tab, so keyboard shortcuts stayed untested.
- **Very long words on a phone.** In two test projects a name of 60 letters pushed the page wider than the screen, and nobody noticed. Builders now prevent it, and QA tries it.
- **The manager no longer sleeps to wait.** Each time it read its whole chat again for nothing.

### New in 0.33.2

- **A plan says what only you can start.** The sandbox does not let agents start some databases. With "Do it all" the team then tried again for nothing. Now the plan waits, uses up no try, and its page shows the folder, the command to copy and what that command starts. Press "It runs, go on" and the same step continues. BotMates never runs the command itself, and it warns you when what it starts was changed after the plan began.
- **Tests are not repeated without need.** In a real project the team ran everything again after changing one colour, which took 8 minutes. All tests run once at the end, and after a small repair only what it touches.
- **Long checks** are split or run side by side, so that none is cut off after ten minutes.
- **Each agent keeps its logs in a folder of its own,** and none reads an old result of another one.

### New in 0.33.1

- **Agents who work side by side do not undo each other.** While others are at work, no agent can take back everybody's changes with Git, and two cannot install packages in one folder at the same moment: in our test one of two packages was lost each time. When a command of one agent writes over a file that another has in work, both hear of it at once, and two new migrations no longer get the same number.
- **Nothing stays of the browsers.** Until now a hidden Chrome that was ended by force left a small folder and unfinished downloads among the temporary files of your computer. Now they go too, also when BotMates itself was ended all of a sudden. The same holds for apps that you try. On Windows and Linux this covers the browser for pictures and the one of an app you try, but not everything of a browser that an agent starts with a command of its own.
- **A picture of your screen,** taken for computer use, does not stay behind when BotMates is ended in that moment.
- **Roles are read right from their names,** also those you gave yourself: a "refactor-engineer" counted as an architect.

### New in 0.33

- **Server and screens are built at the same time.** They used to go one after the other. When a change needs both, the architect first settles how they talk to each other, then two engineers build side by side and join their work with the real server. In our last three comparisons with version 0.32, the same requests took 56 minutes together in place of 63 and cost $11.78 in place of $13.35. Two of the three were faster, one was slower, so yours will differ.
- **More builders for really large work.** Four or more large parts are shared out: up to four agents build at the same time (two on a computer with less than 12 GB of memory), also several of the same kind, such as three frontend engineers. You see each with its part, for example "Frontend Engineer: Orders". Smaller work is not divided, because in our tests that took longer and cost more.
- **They do not get in each other's way.** What one agent has written, no other can change while the first is still at work. This does not cover files that a command writes.
- **One look at the whole, one round of repairs.** Everything the review and the test find goes back together, each point to the agent whose file it is. In a whole product, a part counts as finished only when its last change was looked at.
- **Pictures much faster.** Agents take up to 12 pictures of your app in one go: nine pictures behind a sign-in took 6 seconds on our Mac in place of 25.
- **No browser stays behind.** Chrome windows that agents open without you seeing them are closed when the work ends, and their history and data are deleted. Your own Chrome is never touched. On Windows this covers the browser of the picture tool, but not yet one that an agent starts with a command of its own.
- **Your team knows more, also the one you have.** All ready roles and skills were looked through, shortened and corrected. Agents you already have work with the new text by themselves, unless you changed theirs. Your project's files stay as they are.
- **Less waiting when you are away.** With "Do it all", a request for permission waits 1 minute and a question 3 minutes. A permission ends as a no, never as a yes.

### New in 0.32

- **A whole product from one request.** Say what it should be, in an empty folder or in a project you have already. The team looks at what is there, makes a plan in steps, and then builds one step after the other: each in a copy of its own, reviewed, tested and added to your project. At the end it uses the whole product with fresh eyes and adds what is missing. You find it on the page of your project.
- **You choose how much you want to be asked.** "Do it all, to the end" asks nothing. Or you read the plan first and say yes once, or look at each step before it is added. You can set a limit in dollars, pause, and undo each step.
- **A step that is not finished does not count.** BotMates itself looks whether the last change was reviewed and tested and whether both said yes. If not, the team goes on with that step. After two tries it is your turn.
- **Nobody there?** With "Do it all", a request for permission that nobody answers for 10 minutes ends as a no, never as a yes, and the team looks for another way.
- **Some files always wait for you:** those that steer agents, and those that run by themselves. In a project where npm starts a script by itself, for example "prepare" or "postinstall", every step waits for you to look.
- **Databases:** agents use only the test database that the project itself names. They no longer look for another one on your computer.

### New in 0.31

This version is about one thing: what you wrote yourself is safe when a task is added, taken out and added again. Please update.

- **Undo, then Add again, keeps your own work.** When you changed files after adding a task, took the task out and added it again, your changes were taken back without a word. Now only the work of the task goes in and out.
- **Closed in the middle of Add or Undo:** the project gets back what it had, and the task says so. Until now Undo could say that it had worked and take out nothing.
- **Added more than once?** Undo takes out the last time, and pressing it again the one before. There used to be no way back for the earlier ones.
- **Clashes are not forgotten.** Files with conflict marks cannot go into your project before the team has finished with them, also when the team could not be told. When you and a task changed the same picture, the team gets both versions; yours used to be replaced.
- **Changes that were not seen before:** a new name that differs only in capitals, a file that becomes a folder, and work in "build" or "dist" where your repository keeps those folders, or where nothing makes them again.
- **Part of a larger repository:** the ignore rules of the folders above count too, so a local database there is no longer replaced by the one from a test.
- **Windows line endings, git-crypt and Git LFS:** one changed line is shown as one line, and taking a task out leaves your files in the form they had. Files that such a program encrypts are not sent with a pull request.

### New in 0.30

- **The team grows with the project.** When a project has got screens, an API or another kind of work that nobody on the team is made for, its page offers the fitting expert. Add them with one press, or say "Not needed" and it does not ask again. The team also goes on without them.
- **Continue all.** When several tasks stopped in the middle, for example because BotMates was closed, one button under All work takes them all up again. As many work at once as there is room for, and the others follow by themselves. What you stopped yourself, and what reached your limit in dollars, stays as it is.
- **What you write stays.** An idea in App Studio and a wish on the Dashboard were lost when an agent somewhere else began or ended its work. Files added to a message were lost when you looked at another chat. A new task was lost when BotMates asked first whether the project may bring its own commands. A window could be closed by an older one that had just finished.
- **Fixed:** "Continue in a copy" on a task worked directly in your project instead of in a copy; a task now says that it has to be closed in the other place first. Opening a waiting message for a change and leaving the page held up all messages behind it. When you ticked answers and also wrote your own, only yours was sent. Usage was counted too low after a chat changed to another service. Schedules were deleted when a project was taken off the list; now they wait and come back with it.

### New in 0.29

- **The team fits the project.** A new project used to get a frontend and a backend engineer, whether it needed them or not. Now BotMates looks at the files: screens bring a frontend engineer, an API brings a backend engineer, a phone app a mobile engineer, and so on. A command line tool or an empty folder gets one software engineer who builds whatever is needed. Product, architect, reviewer and QA are always there. You can still add and remove anybody.
- **Small, quick updates.** Most of the download is Node, which seldom changes. The Mac and Windows apps now get only the rest: 1 to 2 MB instead of 28. It is checked like the whole file, and when anything does not fit, the whole file is used. This starts with the update after this one.
- **Large work is done sooner, with fewer tokens.** When your request is clear, requirements and design are made at the same time, and nobody opens the same pictures twice. The same request with the whole team took 136 seconds instead of 222 and 573,000 tokens instead of 758,000. That is one run of each, so yours will differ.
- **Fixed:** one unreadable file in "Try it" could end the whole of BotMates, with every agent at work. "Undo the last restore" took back what you had done since. A backup with more than 300 small apps could not be read again. The storage page could show a wrong size for open tasks on Linux.

### New in 0.28

- **Your plan lasts longer.** Agents no longer read what their work does not need: your own plugins, skills and commands, the tools of Slack, Jira or Calendar, and the list of all other agents. A builder now begins with about 14,000 tokens instead of 26,000, the manager with 23,500 instead of 33,500. Name a skill or a service in your message and it comes along. Switch it off under Settings, General.
- **The manager waits quietly.** It used to read its whole chat again after each start of an agent, only to say that it waits.
- **Review and test at the same time, also for large work.** They used to go one after the other. The builder then gets everything in one message.
- **Work goes on after a broken connection.** When the internet or Claude is gone, or Claude Code ends in the middle, the task tries again after 1, 5, 15, 30 and 60 minutes, and the card and the chat say when. Until now it waited for you to press Continue. "Do not go on by itself", Stop, adding, undoing or going back ends the waiting.
- **Write to work in the cloud.** A task in Claude's cloud has a message box on its card. The answer is on claude.ai, and here when you bring the work back.
- **Fixed:** with a light start, tasks running side by side shared one settings file, so one could get the sandbox rules of another. On a phone, long names of agents were cut off, and cards showed beside the heading while scrolling.

### New in 0.27

- **QA opens apps that have a server.** Until now it could look only at pages that are files. On a Mac it now opens the app that it started itself, signs in, goes to other pages and takes pictures. It cannot open the app of another program or another task.
- **The data of one customer stays apart from another's.** For apps with several companies in them, the team has a new skill: one place in the code that asks for the company, a second lock in the database, and tests that must fail when the protection is taken out. Architect, reviewer and QA check it.
- **More eyes on sign-in and private data.** If your team has a security reviewer, it reads such changes as well as the reviewer.
- **"Before you ship" asks more:** separate customers, known holes in packages, many users at once, and a backup that was really restored.

### New in 0.26

- **A new project comes with its team.** Until now it had none, and Claude did the work alone, without a review or QA by others, unless you added agents yourself. "Add project" now brings the usual six: product, architect, frontend, backend, reviewer and QA. Untick it if you do not want them. A project without agents shows one button to get them.
- **Long lists stay fast.** With more than a hundred finished tasks, "All work" draws a few and the rest on request. In our test it opened in 18 ms instead of 129.
- **What moves comes first.** The overview at the top fills up with finished tasks only when few others are there.

### New in 0.25

- **Several tasks at a glance.** With two tasks or more, the top of the page shows each one with the agent who has it now, what happens there and a ring that fills up with every step. Press one to go to it. Before, one question pushed all other tasks off the screen.
- **Questions are easy to answer.** Each answer is a large card you press anywhere, and it shows clearly which one you chose. The agent's report stands closed above it, one press away.
- **The Models page shows the signs of the services,** so you find yours without reading.
- **Livelier small things.** Short messages come with a friend, show how long they stay and leave softly. Ticks draw themselves. A ready sentence runs into the field. The memory of a chat is a ring.
- **Fixed:** on Windows and Linux, a task that started right after a commit could fail, because Git was still tidying up. The scroll bar lay over the marks in the list of models. The list at the left cut off "Nobody is working right now".

### New in 0.24

- **QA uses your page like a person.** For plain pages BotMates now writes, clicks, chooses, presses keys and loads the page again in a real browser, and says what became of each step. Before, it could only take a picture when the sandbox stopped QA's own browser, so many small tasks ended with "Only partly tested". The browser still starts empty and reaches nothing but the task's own page.
- **Free models that read only text finish their tasks.** Kilo's free model stopped at Test, because its service refuses every message with a picture in it. Such a model now gets a note instead and checks with the words on the page, and may not say that it looked. Models shows "Text only" beside it when you connect a service.
- **Fixed:** the task said "There are no pictures of it" although QA had taken some and only named the file. Claude Code no longer keeps notes for the copy of each task, which nobody would read again. If BotMates ended all of a sudden while "Try it" or Codex was just starting, a part of it could go on in the background; now it ends too. On a phone, the lines that open a report are large enough for a finger, and the model for new work has the full width.

### New in 0.23

- **Far fewer questions.** A task has its own copy of your project, so the team now works in it without asking. You approve the plan, and you are asked before anything outside the copy, such as the internet. In our test, one small change asked 14 times before and once now. Commands pass only inside Claude Code's sandbox: on a Mac, and on Linux where its programs are installed. Windows still asks about commands. Tasks that read the words of others on GitHub (an issue, or comments on a pull request) ask as before.
- **"Tested" is only said when it was.** If QA could not try something, the task says "Not tested" or "Only partly tested", with one button to test it now. Before, a stopped test could still show "Built, reviewed and tested".
- **A question is the first thing you see.** It stands at the top of its task, and its buttons stay in view however long it is.
- **Plainer questions.** No code about the sandbox, the agent's own words before the command, and connecting to an address has its own question.
- **Nothing works on in secret.** If BotMates ended all of a sudden on a Mac or Linux, Claude Code could go on in the background and use up your plan. It now ends too.
- **Fixed:** the memory sign beside the message box looked like something loading; it is a small bar now. Short messages in a chat stand at the top, not between the talk and your answer.

### New in 0.22

- **Usage says which number is what.** Work done in BotMates is shown by service: Claude, Codex, Ollama and the others, each with its own colour, day by day. Below it stands everything Claude Code did on this computer in the last 14 days, also outside BotMates. For that only the numbers in Claude Code's own records are read, never what was written, and nothing leaves your computer. "% of plan left" is your whole Claude plan. The service is known for work from this version on. Codex is counted inside BotMates only.
- **One expert joins several projects at once.** Mark the projects in the Marketplace, or choose all.
- **Nothing you typed is lost.** Words you did not send stay when you open another page or load the page again, and a message that could not be sent goes back to its own chat. The first Escape in a window with a longer text warns you.
- **Fast presses do one thing.** Pressing Start three times made three tasks. Now it makes one.
- **More fits on each page.** Smaller gaps and margins everywhere, two columns in small windows, and buttons that stay in view in long windows.
- **Smoother.** The folding list glides as one piece, projects and agents fold with a movement, and at the start the bots go into the sign at the top.
- **Starts faster.** The part behind the page is ready in about half the time (109 instead of 177 milliseconds on our Mac), because Claude's agent kit is read with the first chat. The first start after an update still reads all of it, to prove that the new version works.
- **Fixed:** pages had no title before the first project was added. The More menu ran out of small windows and opened below the screen on a phone. The model stands beside an answer while it is written. After a lost connection you stay where you were reading.

### New in 0.21

- **The list on the left folds away.** Press the button beside the search, or ⌘B (Ctrl+B on Windows and Linux). A narrow strip stays, with your assistant and your projects one press away. "Projects" and the agents of the open project fold too, and BotMates remembers it. An agent that needs you stays in sight.
- **Fixed: answers say when they were written, as they come.** Until now the time and the model appeared only after the chat was opened again.
- **The bots greet you** when you open BotMates. It takes about two seconds, and a press or a key ends it. With calm movement they stay still.
- **More room for the chat.** The empty frame around the page is gone, and the list, the title and the message box take less space.

### New in 0.20

- **Free models without an account.** Connect Kilo under Models: about a dozen free models, no key needed, within an hourly limit. Some of them may learn from what you send.
- **More services:** Command Code, with free models and up to 1000 requests a day each, and OpenCode with credits or its Go plan. The free models of OpenCode may only be used inside its own program, so they are not offered here. Both were not tested here with real keys.
- **Less memory.** Each chat has a Claude Code of its own, about 190 MB. Now only the last chats you used stay open: one, two or four, by the memory of your computer. The others go on with your next message, with everything they knew.
- **Nothing is left running.** If BotMates ended all of a sudden on a Mac or Linux, an app opened with "Try it" went on in the background. It now ends too.
- **Small models do not run full any more.** BotMates asks each service how much a model can hold, shows it beside the name, and the chat is shortened in time. Before, models below 100,000 tokens could stop with "prompt is too long".
- **Fewer tokens with each step:** one more tool that nobody here uses is left out.

### New in 0.19

- **A new, light app for Windows.** The download is about 27 MB instead of 108 MB, and the app takes about 94 MB on the disk. It shows BotMates with WebView2, the browser engine that is part of Windows, instead of bringing a whole browser. Your chats, settings and window stay. BotMates updates itself to it like to any other version.
- On the few Windows 10 computers without WebView2, BotMates offers Microsoft’s download, or opens in your browser.
- **Fixed:** "Test mouse and keyboard" could fail the first time on Windows, because it did not wait until its own window was there.

### New in 0.18.1

- **Computer use works on Windows too.** An agent can see the screen and use the mouse and keyboard, after your yes in each chat. Password fields and windows with administrator rights stay in your hands.
- **Fixed on a Mac: the button that opened nothing.** Settings, Computer use has an Allow button for each permission. It opens the right page of System Settings, also when macOS does not ask any more, and the tick appears by itself.
- **No project needed.** My assistant can use your computer and your browser too.

### New in 0.18

- **Much smaller.** The Mac download is 28 MB instead of 43 MB, and the app takes 100 MB on the disk instead of 130 MB. The Windows and Linux downloads leave out languages and parts that BotMates never uses.
- **Settings has a new page, Storage.** It shows what BotMates keeps on your computer, and one button makes room: copies of finished tasks whose work is in your project already, and test pictures older than 30 days. You choose each one. Chats stay, and work that is nowhere else is never offered.
- **Less memory.** A chat at rest closes its Claude Code after 8 minutes instead of 30. Your next message opens it again, with everything it knew.
- **Smoother.** Large screenshots are opened beside the page, so they do not hold it up, and a new model rolls into its button.
- **Fixed:** work that was done very quickly gets its tick on the way of the task too.

### New in 0.17

- **Change the model in the middle of a chat, also to another service.** From Claude to Ollama, OpenRouter or Codex and back: the chat stays, everything in it can still be read, and the new model is told what was said so far.
- **Fixed:** a message sent right after its chat was closed or changed its model could be refused. It now waits the moment until the old program has ended.
- **The list of models is always up to date.** BotMates asks your Claude Code which models your plan has, so new ones appear without an update of BotMates: today Opus 5.6, Fable 5.2, Sonnet 5.6 and Haiku 5.5, with older ones folded below. Services you connected are asked again too, models in Ollama and LM Studio appear when they are there, and what a service no longer offers is marked. When the model for new work is gone, BotMates asks you to choose another one and never moves your work to another service by itself. "Look for new models" asks at once.
- **Each answer says which model wrote it**, beside the name.
- **More services:** Groq, Mistral, Cerebras, xAI Grok, Hugging Face, Together AI and Fireworks AI. They were not tested here with real keys.

### New in 0.16

- **Dates and times everywhere.** Each message and answer in a chat says when it was, a line marks each new day, lists show the day and the time, and Updates says the date and the minute of the last check, and when your version came out. Hold the pointer over a time to see the full date.
- **More movement that answers you.** The light under the pointer glides along a list, the arrow leaves with your message, Copy turns into a tick, the button for updates turns while it looks, a line of light runs below the work going on now, and a new accent colour opens in a circle like dark mode. Calm movement still switches all of it off.
- **Fixed:** on a phone the list of models could open partly outside the screen.

### New in 0.15

- **Pages flow into each other.** The old page leaves, the new one is already there, and the title of a task travels from the list into its chat and back.
- **Dark and light open in a circle** from where you pressed. The mark of a filter slides to your choice, tiles light up under the pointer, and lists come up softly while you scroll. With calm movement all of this stays still.
- **More room for the chat.** Team and task share one row above it instead of two.
- **A finished task is easier to read:** a larger screenshot, no second row of the team, and everything to press in one line.
- **Every agent starts with about 30 % fewer tokens** (35,800 before, 25,200 now, measured on a computer with many skills). Tools that BotMates never uses are left out, and long lists and outputs are shortened.

### New in 0.14

- **Free models from more services.** Models has a new part "Free models": Google Gemini, OpenRouter, Z.ai Flash, NVIDIA, Cloudflare and SambaNova, beside Ollama and LM Studio. Each says what is free, where you make your key, and whether they learn from what you send. You use your own key, and the limits are theirs.
- **Services that speak the OpenAI format work too,** for example Groq, Mistral or Cerebras. BotMates translates on your computer. Your key goes only to the service you saved it for.
- **Fewer tokens.** Agents no longer get the same rules twice. Long chats are shortened at 200,000 tokens and stay readable for you. Teams on other services start with only what they need.
- **Agents follow good practice.** Before a larger change they read a short guide: the project's own way first, reuse, checks on the server, clear errors, no database question inside a loop. The reviewer looks for the same things. It is also in the Marketplace as "Code well".
- **The skills you gave an agent are always there,** also with the light start.

Models other than Claude are experimental. The new services were tested here with stand-ins, not yet with real keys of each one.

### New in 0.13

- **A new look.** The areas are a narrow strip on the left, with your projects beside them and what happens there right now. On a phone they are at the bottom. Letters, corners, gaps and shadows follow one system on every page.
- **"New agent" shows the ready experts.** CTO, frontend, backend, database, queue, AI, QA, security and more: 17 in all. One press fills in the job and the knowledge. You also choose the skills in the same window, your own ones too.
- **Choosing a model has its own window,** with search and plain words about each one. It also says how free models work: Ollama or LM Studio on your computer, or OpenRouter.
- **A ring shows how full a chat is.** Press it to see what fills it, and shorten a long chat with one press.
- **Long chats keep their beginning.** When Claude shortened a long chat, everything before that was missing after opening it again, and Claude's summary looked like your own message. Both are repaired, also for older chats.
- **One clear next step.** A finished task has one strong button. Everything else is behind the button with the three dots.
- **Waiting shows what is going on.** Nothing flickers for short waits. For long work a bot shows the step in words. A message you send appears at once.
- **New movements and pictures,** all drawn for BotMates. The Calm setting still switches the movements off.
- **Messages no longer cover the title,** and end with the page they belong to.
- **Teams make better looking web pages.** They get design skills, offer you three looks before a new page is built, and look at their own work. Lists and dashboards on phones are not good enough yet.

**Still on 0.11.0 or older? Please update.** 0.12 fixed a fault in which adding a task could replace ignored files of yours, such as `.env`.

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
