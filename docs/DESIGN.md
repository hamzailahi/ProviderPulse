# Design principles

How ProviderPulse should look, read and behave. Colors, type and spacing are defined
once, in `v2/assets/tokens.css`. This page says how to use them.

## Feel

Calm, clear and trustworthy, like a good clinic's front desk. White and pale surfaces,
one strong action per screen, no decoration that carries no meaning.

## Look

- **Every page has one look** (2026-12-28). Blue is for places and actions, navy for clinicians,
  the top bar and the portal's side menu. Green, amber and red mean something (good, caution,
  danger) and are never used as decoration.
- **Yellow is only for the main search button**, the dashboard's Change, and the "you are here"
  mark on a map. A screen never has two yellow buttons.
- **Buttons are fully rounded.** Boxes and cards keep 8px corners.
- **Color never works alone.** Pair it with a word, an icon or a shape.
- **Geist for all text**, with Inter as the fallback. Body text is 16px; small text is 14px.
- **Space in steps of 4px**, and only the two shadows in the token file.
- Use the tokens and the shared `pp-` parts. A raw color code in a page is a mistake.
- The patient site, portal and dashboard are light only.

## Words

- Plain words and short sentences. Say what a thing means for the reader.
- Buttons say what happens: "Show the answer", not "Submit".
- Use the same name for the same thing on every page.
- An error says what went wrong and what to do next. It never blames the reader. A missing answer
  is asked for beside its box, not in a panel over the page.
- The homepage (`/`) is for patients: one search box first, then kinds of care. It has no section
  for doctors until the attorney approves one, only the small "For providers" link.
- Give numbers a unit, a place and, where it matters, a date.
- No em dashes. Vary sentence structure.

## Behavior

- **Phones first.** Check at 390px wide: no sideways scrolling, inputs at 16px so the
  phone does not zoom, and buttons big enough for a thumb.
- **Every screen has four states:** loading, loaded, empty and failed. Empty and failed
  must look and read differently.
- **Show progress on anything slow,** and show what is ready while the rest loads.
- **Nothing covers the map or the main button.** On the dashboard from 1,000px wide the words
  and the key float over the map. Both can be put away, and results and popups are placed in
  the part left clear. A long note shows one short line, with the rest behind Details. On a
  phone the admin's "view as" is a strip at the top of the page and floats over nothing.
  On a computer the dashboard's panel stops above it. Map backgrounds are pale, so pins
  carry the color. Patient search and the portal use `streets-v2-light`, which keeps town names
  and highway numbers for finding your way; the dashboard uses `dataviz`.
- **Boxes that belong together share a row or stack.** None is left alone on a second row, and
  cards that follow each other have the same gap. A closed help bubble takes no room; an open one
  stays inside its panel.
- **Nothing moves under the pointer.** Motion is short and stops for people who ask
  their device for less of it.
- **Destructive buttons need a press and hold.**
- **Everything works by keyboard and screen reader:** visible focus, a label on every
  field, readable contrast (WCAG 2.2 AA).
- Patient screens work in English and Spanish.

## Before calling a screen finished

Look at it on a phone and a desktop with real content, with a very long practice name,
with nothing to show and with the data failing. The `verify` skill does the first pass.
