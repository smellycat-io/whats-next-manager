# MVP work queue (updated Jan 1, 2027)

The order the dev agent works in, and what's waiting on Elise. Supersedes the build order in whats-next-backlog.md for the MVP. The List, sprint planning and quarterly planning work is owned by SPRINT-PHASES.md (phases 1 to 6, each starts only when Elise says so). MVP test: Brian signs in without Elise's help, sees what's his, does it, and Elise, Curt and Brian run the next two-week sprint in the app.

**Who runs this:** the "Feature | Projects, Epics, Tasks" chat is the main dev manager until the MVP is done (Elise, January 1, 2027). It keeps this queue, writes the dev's prompts and checks the dev's work. Elise still decides what starts and says "promote".

## Done
- Live on main (promoted Dec 30, 9:19 PM, #276): #262 My Tasks and live updates, #264 manager input, #266 task people, #268 list stability, #270 calendar today mark, #271 drag and drop, #273 undo and Done today, #274 invitees tagged "Invited", #275 fixed two-week sprints with goals.
- Live on main (Jan 1, 2027, #304): plain words (#303, item 1b).
- Live on main (Jan 1, 2027): the small epics and permission cleanup (#300, item 4) and the expired-token fix (#301, item 1).
- Live on main (Jan 1, 2027, #299): the Workspace and Project dashboards on the web (#297), and no Area filing in Workspaces (#298).
- Live on main (Jan 1, 2027, #296): #278 epics, #279 forgot password, #281 and #282 the code-standards cleanup, phases 1 to 5 of SPRINT-PHASES.md, "Turn into an epic", and #295 the four sprint board and planning fixes. The existing tasks are moved and the migration code is deleted. Q1 2027 isn't planned. Stage and production match.

## Now
- Item 4a, the phone dashboards and "Add a task" on both. Elise said yes on January 1, 2027, and the prompt is written for her to send.

## Next
- The numbered queue below, in order.

One thing in progress at a time.

## Queue, in order
1. fix/manager-token-expired. Done (#301). The app renews an expired token and resends once. If it can't, it says "Your session ended. Sign in again".
1a. fix/no-area-filing-in-workspaces (Elise, Jan 1). Done (#298). Workspaces and the Projects in them can't be filed under an Area, and lose "Filed under".
1b. feature/plain-words (Elise, Jan 1: part of the MVP). The words on screen change to the plain set in PLAIN-WORDS.md, from one shared word list, on web and phone. Stored names don't change. Everyone in PMI sees the plain words (Elise, Jan 1). The Agile set and the choice come later. Sprint stays, with an info icon that explains it (Curt likes the word). Open questions and Backlog stay too. Done (#303). Item 7a (Staff to Team member) and item 7 (Vault) change labels too, so they can go together.
2. feature/forgot-password-screen. Built and on production (#279), web and phone. Only the phone's "No account" choice may still be open (see below).
3. fix/my-tasks-grouping. Prompt written, on hold. Remove Person from Group by on My tasks.
4. fix/empty-epic-and-sprints-permission. What's left of the epics dashboard fix after #297: an epic with no tasks says "No tasks yet". Also removes the unused "sprints" permission. "Add an epic" stays on the List. Done (#300).
4a. feature/phone-dashboards. The Workspace and Project dashboards on the phone, to match the web's (#297). Has to be done before Elise's phone review and going live to others. Also adds an "Add a task" box to Tasks this sprint, on web and phone. Order on the phone (Elise, Jan 1): This sprint, Tasks this sprint, Ask your manager, Mini-projects in this sprint, Open questions, Calendar, Chat, Projects (Programs on a Project), Desks, Budget. Prompt written.
5. Code-standards review pass. Done (#281, #282).
6. feature/workspace-beta (F30). Hide the personal dashboard, Areas and personal Projects for Workspace-only accounts. An account with no Workspace sees "Please contact us if you are interested in the beta program." Each account needs a list of add-ons. Prompt not written.
7. refactor/vault-label. Rename Documents to Vault in menus, titles and docs only. Code names stay. Prompt not written.
7a. refactor/rename-staff-to-team-member (Elise, Dec 31). The role "Staff" becomes "Team member", label only. The stored value stays "staff" (no migration), the label lives in one shared place on web and phone, PERMISSIONS.md, COLLABORATION.md and EPICS.md are updated, and the PMI desk "staff management" is left alone. Prompt written, on hold. After it merges, update "Staff" in whats-next-two-programs.md.

Sprint and List work, from SPRINT-PHASES.md. Written by the design agents. Elise says when each phase starts, and it starts once the one before is merged to stage.
8. Phase 1, feature/task-sprints: where a task is. Done.
9. Phase 2, feature/list-by-sprint: the List by sprint, Kanban showing this sprint, Done today tab removed. Done.
10. Phase 3, feature/list-drag-and-move: dragging, the Move menu, undo, the deadline pop-up. Done.
11. Phase 4, feature/sprint-planning (SPRINT-PLANNING.md): a team plans its sprint. Done. A team can now plan and run a real sprint in the app.
12. Phase 5, feature/list-tasks-and-epics-toggle: epics on the List. Done.
13. Phase 6: quarterly planning. Not ready (QUARTERLY-PLANNING.md).

Then the rest of the MVP:
14. feature/deadline-kinds. A date plus who set it, with "not sure" (F6). Check it against LIST.md's deadline rules before writing a prompt.
15. feature/desks-and-owners (F24).
16. feature/waiting-blockers (F8).
17. feature/connect-claude-guide (F1).
18. Manager formatting. Waits on Elise's wireframes from the manager design chat. Include the error states the manager wireframes lack ("Couldn't load the chat", "Your session ended").
19. Watching a task. Design is open (feed contents first). Then a build. The notifications design (its own chat) may overlap.
20. feature/vault-google-drive. Google Drive links in the Vault, picked with Google's file picker. Waits on the multi-account Google connection (ROADMAP.md) and on Elise's answer.

Not built yet, proposals only: Kanban with epics (the Epics boards). Not part of the phases: how people hear about changes (the notifications design), teams on desks and Projects, Capacity.

## After the MVP
- Phone: editing comments, and editing Lead and Involved.
- A private "Related to" link from an Area to a Workspace's Project (PIN on My MBA): it opens the Project and does nothing else. Not designed. Waits until Elise knows which project she's using for her MBA.
- Workspace goals (held until goals are designed), Stand Up and Stand Down, size and price, triggers, personal space, the matrix switch, F26 to F29.

## Needs Elise's call
- The List questions I asked earlier (shared order, whether a deadline adds a task, room in a sprint, places with no sprint) are settled in LIST.md and SPRINT-PHASES.md. The dev agent asks about anything the docs don't cover.
- The phone's "No account" choice on forgot password: (a) keep the phone neutral, (b) switch the phone's protection off so it says "No account uses that email" like the web, or (c) switch it on for the web too so both are neutral. Elise asked for the account-exists message (which is (b)). (c) is the safest, and (b) is an infrastructure change that stops for a diff.
- The invite email (DKIM and DMARC): send invites from a What's Next domain (DNS records, a new service, IAM) or keep the copyable invite link for now.
- The unzip carry-on: the dev agent wants a decision. Elise to paste its wording.
- Watching: what goes in a watcher's feed (first question), and which reading of "edits to tasks need to be universal for everyone that are not viewers" (who can edit, or what the feed shows).
- Vault: picker, pasted link, or both.
- Budget in week one for Brian? (asked Dec 30, unanswered).
