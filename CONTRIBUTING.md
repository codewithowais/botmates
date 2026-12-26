# Contributing

1. Install Node 22 or newer and Claude Code, then run `npm install` and `npm start`.
2. Keep changes small. There is no build step and no framework: `server/` is plain Node, `web/` is plain JavaScript and CSS.
3. Add a test in `test/` for what you change and run `npm test`. The tests use a stand-in for Claude, so they need no login and cost nothing.
4. For changes on the screen, add a screenshot in light and dark to the pull request.
5. The website is in `site/`. After a change there, in `web/people.js` or in `web/icon.svg`, run `npm run site`.

Never commit the `data/` folder. It holds your own chats and project list.
