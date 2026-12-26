/* Apps an agent can work with. Every address was asked once (December 2026) how a program may connect:
   signin: it lets Claude Code register by itself, and the owner signs in in the browser.
   open:   it answers without any account.
   plugin: the maker's own plugin in Anthropic's official list brings the sign-in along.
   token:  the owner makes an access token at the service and pastes it into the terminal, never into BotMates. */
const s = 'signin', o = 'open', p = 'plugin', t = 'token';
export const APPS = [
  ['slack', 'Slack', 'Read channels and send messages', 'Talk', p, 'slack', 'What did the team decide in Slack today?'],
  ['intercom', 'Intercom', 'Customer conversations', 'Talk', s, 'https://mcp.intercom.com/mcp', 'What do customers ask most this week?'],
  ['zoom', 'Zoom', 'Meetings and recordings', 'Talk', p, 'zoom-plugin', 'Sum up my last Zoom meeting.'],
  ['granola', 'Granola', 'Notes from your meetings', 'Talk', s, 'https://mcp.granola.ai/mcp', 'Make tasks from my last meeting.'],
  ['calendly', 'Calendly', 'Bookings and free times', 'Talk', s, 'https://mcp.calendly.com', 'Who booked a call this week?'],

  ['linear', 'Linear', 'Issues and projects', 'Plan', s, 'https://mcp.linear.app/mcp', 'Take the top issue in Linear and fix it.'],
  ['atlassian', 'Jira and Confluence', 'Tickets and team docs', 'Plan', s, 'https://mcp.atlassian.com/v2/mcp', 'Which Jira tickets are blocked, and why?'],
  ['asana', 'Asana', 'Tasks and projects', 'Plan', p, 'asana', 'What is due in Asana this week?'],
  ['trello', 'Trello', 'Boards and cards', 'Plan', s, 'https://mcp.trello.com/v1', 'Turn this plan into Trello cards.'],
  ['clickup', 'ClickUp', 'Tasks, docs and goals', 'Plan', s, 'https://mcp.clickup.com/mcp', 'Write the ClickUp tasks for this feature.'],
  ['monday', 'monday.com', 'Boards and work', 'Plan', s, 'https://mcp.monday.com/mcp', 'Update the board with what was finished.'],
  ['todoist', 'Todoist', 'Your own list', 'Plan', s, 'https://ai.todoist.net/mcp', 'Plan my day from Todoist.'],
  ['miro', 'Miro', 'Boards and diagrams', 'Plan', s, 'https://mcp.miro.com', 'Draw how our checkout works in Miro.'],

  ['notion', 'Notion', 'Pages, docs and databases', 'Docs and files', s, 'https://mcp.notion.com/mcp', 'Write the release notes into Notion.'],
  ['airtable', 'Airtable', 'Tables and records', 'Docs and files', s, 'https://mcp.airtable.com/mcp', 'Add these leads to Airtable.'],
  ['dropbox', 'Dropbox', 'Files and folders', 'Docs and files', s, 'https://mcp.dropbox.com/mcp', 'Find the newest contract in Dropbox.'],
  ['box', 'Box', 'Files and folders', 'Docs and files', p, 'box', 'Sum up the folder Q4 in Box.'],
  ['typeform', 'Typeform', 'Forms and answers', 'Docs and files', s, 'https://api.typeform.com/mcp', 'What did people say in the last form?'],

  ['github', 'GitHub', 'Issues, pull requests and actions', 'Code', t, 'https://api.githubcopilot.com/mcp/', 'Which pull requests wait for me?'],
  ['gitlab', 'GitLab', 'Issues, merge requests and pipelines', 'Code', s, 'https://gitlab.com/api/v4/mcp', 'Why did the last pipeline fail?'],
  ['sentry', 'Sentry', 'Errors from your live app', 'Code', s, 'https://mcp.sentry.dev/mcp', 'Find the most common error and fix it.'],
  ['datadog', 'Datadog', 'Logs, metrics and alerts', 'Code', p, 'datadog', 'What got slower since yesterday?'],
  ['grafana', 'Grafana', 'Dashboards and alerts', 'Code', s, 'https://mcp.grafana.com/mcp', 'Show the errors of the last hour.'],
  ['newrelic', 'New Relic', 'How your app performs', 'Code', s, 'https://mcp.newrelic.com/mcp', 'Which page is the slowest?'],
  ['pagerduty', 'PagerDuty', 'Incidents and who is on call', 'Code', p, 'pagerduty', 'Write up last night\u2019s incident.'],
  ['playwright', 'Playwright', 'A browser for your testers', 'Code', p, 'playwright', 'Test the sign-up page in a real browser.'],
  ['expo', 'Expo', 'Phone apps and their builds', 'Code', s, 'https://mcp.expo.dev/mcp', 'Why did the last build fail?'],

  ['vercel', 'Vercel', 'Deployments and logs', 'Hosting and data', s, 'https://mcp.vercel.com', 'Is the newest deployment healthy?'],
  ['netlify', 'Netlify', 'Sites and deployments', 'Hosting and data', s, 'https://netlify-mcp.netlify.app/mcp', 'Put this page live on Netlify.'],
  ['cloudflare', 'Cloudflare', 'Workers, DNS and storage', 'Hosting and data', s, 'https://mcp.cloudflare.com/mcp', 'Which of my Workers have errors?'],
  ['railway', 'Railway', 'Services and logs', 'Hosting and data', s, 'https://mcp.railway.com', 'Show the logs of the last crash.'],
  ['supabase', 'Supabase', 'Database, auth and storage', 'Hosting and data', s, 'https://mcp.supabase.com/mcp', 'Check my tables for missing rules.'],
  ['neon', 'Neon', 'Postgres databases', 'Hosting and data', s, 'https://mcp.neon.tech/mcp', 'Make a test copy of my database.'],
  ['prisma', 'Prisma', 'Databases and migrations', 'Hosting and data', s, 'https://mcp.prisma.io/mcp', 'Plan the migration for this change.'],
  ['mongodb', 'MongoDB', 'Collections and queries', 'Hosting and data', p, 'mongodb', 'Which queries need an index?'],
  ['huggingface', 'Hugging Face', 'Models, data sets and papers', 'Hosting and data', o, 'https://huggingface.co/mcp', 'Find a small model for speech.'],

  ['figma', 'Figma', 'Designs and components', 'Design and web', s, 'https://mcp.figma.com/mcp', 'Build the selected frame as a page.'],
  ['canva', 'Canva', 'Designs and templates', 'Design and web', s, 'https://mcp.canva.com/mcp', 'Make a poster for our launch.'],
  ['webflow', 'Webflow', 'Sites and content', 'Design and web', s, 'https://mcp.webflow.com/mcp', 'Correct the texts on my site.'],
  ['wix', 'Wix', 'Sites and shops', 'Design and web', s, 'https://mcp.wix.com/mcp', 'Add a page about delivery.'],
  ['wordpress', 'WordPress.com', 'Posts and pages', 'Design and web', s, 'https://public-api.wordpress.com/wpcom/v2/mcp/v1', 'Draft a post about the new version.'],
  ['sanity', 'Sanity', 'Content and its structure', 'Design and web', s, 'https://mcp.sanity.io', 'Add an author field to articles.'],
  ['contentful', 'Contentful', 'Content and its structure', 'Design and web', s, 'https://mcp.contentful.com/mcp', 'Which entries are still drafts?'],
  ['cloudinary', 'Cloudinary', 'Pictures and videos', 'Design and web', s, 'https://asset-management.mcp.cloudinary.com/mcp', 'Find pictures without a description.'],

  ['stripe', 'Stripe', 'Payments and customers', 'Money and shops', s, 'https://mcp.stripe.com', 'Which payments failed this week?'],
  ['paypal', 'PayPal', 'Invoices and payments', 'Money and shops', s, 'https://mcp.paypal.com/mcp', 'Which invoices are still open?'],
  ['square', 'Square', 'Sales and items', 'Money and shops', s, 'https://mcp.squareup.com/mcp', 'What sold best this month?'],
  ['shopify', 'Shopify', 'Shops, themes and apps', 'Money and shops', p, 'shopify-ai-toolkit', 'Check my theme for mistakes.'],
  ['plaid', 'Plaid', 'Bank connections of your app', 'Money and shops', s, 'https://api.dashboard.plaid.com/mcp/', 'Why do some bank links fail?'],

  ['hubspot', 'HubSpot', 'Contacts and deals', 'Customers and growth', p, 'hubspot-sales', 'Which deals went quiet?'],
  ['posthog', 'PostHog', 'What people do in your app', 'Customers and growth', s, 'https://mcp.posthog.com/mcp', 'Where do people leave the sign-up?'],
  ['mixpanel', 'Mixpanel', 'What people do in your app', 'Customers and growth', s, 'https://mcp.mixpanel.com/mcp', 'Compare this week with the last one.'],
  ['amplitude', 'Amplitude', 'What people do in your app', 'Customers and growth', s, 'https://mcp.amplitude.com/mcp', 'Which feature keeps people coming back?'],
  ['klaviyo', 'Klaviyo', 'Email campaigns', 'Customers and growth', s, 'https://mcp.klaviyo.com/mcp', 'Which email worked best?'],
  ['semrush', 'Semrush', 'Search words and rankings', 'Customers and growth', s, 'https://mcp.semrush.com/v1/mcp', 'Which words should this page aim for?'],
  ['resend', 'Resend', 'Emails your app sends', 'Customers and growth', s, 'https://mcp.resend.com/mcp', 'Which emails bounced today?'],
  ['zapier', 'Zapier', 'Thousands of other apps', 'Customers and growth', s, 'https://mcp.zapier.com/api/v1/connect', 'Send new form answers to my sheet.'],
  ['make', 'Make', 'Your own automations', 'Customers and growth', s, 'https://mcp.make.com', 'Run my weekly report scenario.'],

  ['context7', 'Context7', 'Current docs for libraries', 'Knowledge', o, 'https://mcp.context7.com/mcp', 'Use the newest docs for this library.'],
  ['deepwiki', 'DeepWiki', 'Explains any public repository', 'Knowledge', o, 'https://mcp.deepwiki.com/mcp', 'How does this open source project work?'],
  ['exa', 'Exa', 'Search made for agents', 'Knowledge', o, 'https://mcp.exa.ai/mcp', 'Find three rivals and compare them.'],
  ['microsoft', 'Microsoft Learn', 'Docs for Azure, .NET and Windows', 'Knowledge', o, 'https://learn.microsoft.com/api/mcp', 'How do I sign a Windows app?'],
  ['aws', 'AWS docs', 'Docs for every AWS service', 'Knowledge', o, 'https://knowledge-mcp.global.api.aws', 'Which AWS service fits this job?'],
].map(([id, name, about, group, kind, at, example]) => ({ id, name, about, group, kind, example, ...(kind === p ? { plugin: `${at}@claude-plugins-official` } : { url: at }) }));

/* What the terminal does. The service's own page does the sign-in; a token is typed there and shown to nobody. */
export function connectSteps(a, { quote, win }) {
  const add = `claude mcp add --transport http --scope user ${a.id} ${quote(a.url || '', win)}`, tell = s => `echo ${quote(s, win)}`;
  if (a.kind === 'open') return [add, tell(`${a.name} is connected. Your agents can use it in every new chat.`)];
  if (a.kind === 'plugin') return [`claude plugin marketplace add anthropics/claude-plugins-official; claude plugin install --scope user ${a.plugin}`, tell(`If ${a.name} asks for a sign-in: type /mcp, choose it and follow your browser.`), 'claude'];
  /* The token never becomes part of a command, where other programs could read it: Claude Code notes a placeholder, and the terminal then puts the token in its place. */
  if (a.kind === 'token') {
    const hole = `botmates_token_${a.id}`, put = `${add} --header "Authorization: Bearer ${hole}"`, hello = tell(`Make an access token for ${a.name} on its website, then paste it here. BotMates does not see it.`), done = tell(`${a.name} is connected. Your agents can use it in every new chat.`);
    return win ? [hello, '$t = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host "Token (stays hidden)" -AsSecureString))).Trim()', `if ($t -notmatch '^[A-Za-z0-9_.-]+$') { throw 'That is not a token. Nothing was changed.' }`, put, `$f = Join-Path $(if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { $HOME }) '.claude.json'; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('${hole}', $t))`, done]
      : [hello, `printf 'Token (stays hidden): '; stty -echo; read -r T; stty echo; echo`, `case "$T" in ''|*[!A-Za-z0-9_.-]*) echo 'That is not a token. Nothing was changed.'; false;; esac`, put, `T="$T" perl -pi -e 's/${hole}/$ENV{T}/g' "\${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json"`, done];
  }
  return [add, tell(`Now type /mcp, choose ${a.id} and sign in. Your browser opens for that.`), 'claude'];
}
