# Brand

What's Next puts clients, projects and home in one plan, for freelancers
and founders. The brand is calm, grounded, crisp and professional.
Tagline: "Clients, projects and home in one clear plan."

The source is Elise's brand kit (What's Next brand PDF and its files).
This doc records what the apps use from it.

## Logo

The next icon sits beside the name: a stack of cards with the next one in
front and an arrow on it. The apostrophe in the name takes the icon's color.

- Use the files as they are. Typing the name in the brand font does not
  give the logo, because the apostrophe is custom.
- `logo-on-light.svg` on white or pale backgrounds; `logo-on-dark.svg` on
  evergreen or dark ones. The web sidebar is evergreen, so it always uses
  `logo-on-dark.svg`; the narrow-screen top bar switches with the color
  scheme (`Logo` in `layout/AppShell.tsx`).
- `icon-on-light.svg` / `icon-on-dark.svg` where the name is already
  nearby. `app-icon.svg` is the app icon.
- Keep clear space of half the icon's width. Smallest logo: 110px wide.
- In running text write What's Next, with a capital W and N.

Web files live in `apps/web/public/` (logos in `brand/`, favicons, home
screen icons, `site.webmanifest`, and `og.png` for link previews). The
phone's icons in `apps/mobile/assets/` are drawn from `app-icon.svg`:
`icon.png` is full-bleed (iOS rounds it), and the Android adaptive icon is
an evergreen background with the artwork inside the safe zone, plus a
one-color monochrome version.

## Color

Evergreen and green carry the brand. New leaf (`signal`) marks the one
thing to do next, so each screen uses it once, apart from the logo. Leaf on
white is unreadable: on light backgrounds use `accent`. In dark mode
`accent` is leaf too, because green is too dim there.

The tokens (light and dark) are in `apps/web/src/styles.css` `:root` and
`apps/mobile/src/theme.ts` `colors`; keep both in step with the kit.

The web sidebar is a brand panel, as in the Dec 17 wireframes: `brand`
background, `brand-text` links, `brand-muted` section labels, "None yet"
and footer links, the current page as an `accent` pill, unread counts as
`signal` pills, and heading apostrophes in `signal`. On narrow screens the
top bar stays `surface-sunk`. A page's own list, like a chat's, marks its
current item the same way, as an `accent` pill. `surface-sunk` is for wells,
neutral badges, the view switch's track and the narrow-screen top bar.

## Type

Schibsted Grotesk, one family for everything (SIL Open Font License).

| Style | Size / line | Weight | Tracking |
| --- | --- | --- | --- |
| display | 40px / 44px | 700 | -0.035em |
| title | 24px / 29px | 700 | -0.02em |
| heading | 17px / 22px | 600 | 0 |
| body | 15px / 22px | 400 | 0 |
| label | 13px / 18px | 600 | 0 |
| small | 13px / 18px | 400 | 0 |

Section labels are sentence case at `label` size.

**The heading apostrophe.** In headings, the apostrophe takes the logo's
color: `accent` on light backgrounds and `signal` on evergreen and dark
ones. Body text, labels and buttons stay one color. The `Heading` component
does this, so never color an apostrophe by hand. Use `Heading` for every
heading; a test rejects raw `h1`–`h3` tags.

How it works: `splitApostrophes` in `packages/brand-text` splits text into
runs. An apostrophe inside a word, or ending one when no quotation is open
(the clients’ plan), is marked, and a straight one becomes curly (’).
Quotation marks are left as typed. Web wraps each mark in
`.heading-apostrophe`, colored by `--apostrophe` (`accent`, so leaf in dark
mode; `.next-card` sets it to `signal`). The phone's `Heading` colors it
`accent`, or `signal` with `onBrand`. The web guard is
`apps/web/src/layout/headings.test.ts`; the phone has no test runner yet,
so its headings are checked by review.

## Shape and spacing

Spacing steps are 4, 8, 12, 16 and 24px. Inputs, rows and standard cards
use an 8px radius; the Next card uses 20px. Primary buttons and badges are
pills.

- **Primary button:** an `accent` pill.
- **Secondary button** (`.outline-button`): an outlined pill, with a
  `surface` fill, a `border` edge, and `text` at label weight. Attach, New
  desk, Add project and See what's coming use it.
- **View switch** (`ViewSwitch`): pills on a `surface-sunk` track, with the
  chosen one an `accent` pill and counts inside. Page views, tracker tabs
  and the settings tabs all use it.
- **Settings:** each setting is on its own card.

## The Next card

One evergreen card at the top of the day: the label "Next" in leaf, the
task in white, one line of detail in lichen (`brand-muted`) and one leaf
button. A screen never shows two.

## Voice

Short, plain and specific. Name the task, the client and the time. Buttons
say what happens ("Send", "Mark done"). When something fails, say what
happened and what to do. No exclamation marks, streaks or guilt about
unfinished tasks.
