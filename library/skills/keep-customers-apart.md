---
title: Keep customers apart
about: Makes sure no company ever sees the data of another
group: Build
icon: check
color: navy
example: Several companies will use this app. Keep their data apart
description: "Tenant isolation for apps that several companies, teams or customers share (multi-tenant, SaaS). Use when you design, write, review or test anything that reads or saves data belonging to one of them."
---
It must not depend on somebody remembering a filter. "Tenant" is the company, team or customer that owns a record.

**Design**
1. Write down which tables belong to a tenant and which are shared by all. Every table of a tenant has a required `tenant_id`, also the ones "below" another table.
2. The tenant comes from the sign-in on the server, looked up again at each request. Never from the address, the body or a header alone: if somebody belongs to several, the server checks the membership each time.
3. One place sets the tenant for every question to the database, and code cannot get to the data around it. With PostgreSQL that is row-level security with FORCE, a database user of the app that neither owns the tables nor is superuser or BYPASSRLS (those skip every rule), and the tenant set for the transaction (`set local`), not for a connection that others use next. A view needs `security_invoker`. Without PostgreSQL, one small layer that adds the tenant by itself and refuses to work without one.
4. The database holds it too: unique rules contain `tenant_id`, and a link to another table contains it as well (`foreign key (tenant_id, project_id)`), so a record cannot point into another tenant.

**The ways people forget**
Lists, search, counts and totals, autocomplete, exports, files and their addresses, background jobs, caches (the tenant belongs in the key), live updates, e-mails, logs, invitations, the audit list, scripts and pages for your own staff, and ids inside a body: moving a task to a project of another tenant.

**Answers**
A record of another tenant gets the same answer as one that does not exist: 404, the same words. Rights inside a tenant (admin, member) are a second check, on the server, after the tenant.

**Test, always**
- As the database user of the app, never as the owner of the tables. Two tenants, a person in each. For every route: A asks for, changes and deletes a record of B by its id, and puts an id of B into a body. The answer is 404, and the record of B is unchanged in the database.
- Lists, search, counts and exports of A hold nothing of B. Give B a word that is easy to find, and look for it.
- The test compares its list of routes with the one in the code: a new route without such a test turns it red.
- Prove once for the one place that the test can fail: take the filter out in a copy and see it red.
- Nobody signed in, and somebody who was removed a moment ago, get nothing.

**Review**
Name every question to the database that does not go through the one place, also when it is harmless today.
