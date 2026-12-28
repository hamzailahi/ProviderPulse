# Security principles and threat model

What we protect, from whom, and where not to worry. Use it to judge a change. The
detailed rules are in `.claude/rules/privacy.md` and `functions.md`; vendor agreements
are in `docs/hipaa-readiness.md`.

This file is public. Never write an unfixed weakness here. Tell the owner directly.

## What we protect, most important first

1. **Patient information:** profiles, conditions, appointment requests, documents, and
   what someone searched for when it could point to them.
2. **Accounts:** who can act as a practice, a patient, staff or the admin.
3. **The keys** that can write to the database or spend money.
4. **The truth of the directory:** a false listing sends a sick person to the wrong
   place.
5. **The owner's bill** for AI, maps and hosting.

## Who might cause harm

| Who | What they might try | Main defense |
|---|---|---|
| Someone posing as a practice | Claim another doctor's listing | Registry name match, exclusion-list check, one owner per NPI, admin review when unsure |
| An excluded provider | Appear as a normal listing | NPI match is refused; a name and state match waits for a person |
| A curious or hostile visitor | Read private rows, send odd input, run up costs | Database row rules, fixed lists of public fields, input checks, size and time limits |
| A signed-in user | Give themselves another role, or open someone else's record | Role and ownership checked on the server, on every request |
| Someone feeding text to the AI | Make it reveal data or take an action | It has read-only tools, fixed lists of tables, and no keys |
| Us, by accident | Commit a key, log a patient's details, publish one field too many | The rules below, code review, tests |

## Rules that are never traded away

- **The server decides who you are.** Hiding a button is not protection.
- **When a safety check cannot run, the answer is no.** Unknown is never cleared.
- **Never log patient information.** Record which field changed, not its value.
- **Public data leaves through a fixed list of fields.** Adding one is a decision. Small
  counts stay hidden, because one search in a small ZIP can identify a person.
- **No secrets in the repo,** even while it is private.
- **Patient sign-up and document upload stay off** until an attorney and the vendor
  agreements allow them. Test with invented people.
- **Text from outside is never trusted as code,** AI output included.
- **Check a permission change as a real visitor would,** with the public key. A
  permission fix here once reported success and changed nothing.

## Where not to be over-cautious

- **The provider directory is public.** Names, NPIs, specialties and Medicare billing
  totals come from federal files that anyone can download. Do not hide them or add
  sign-in in front of them. Street addresses are the exception: see the next section.
- **The publishable Supabase key and the map key are meant to be in the page.** The
  database's row rules are the protection.
- **The market dashboard's sign-in is a business choice,** not a privacy control. The
  tables under it are public data.
- **Copying our public listings** is not a threat worth slowing real visitors for.
- **State-level attackers and physical access** are left to our vendors.

## Home addresses

This replaced "do not hide practice addresses" on 2026-12-28. Some clinicians gave the
federal registry their home, and copying it here makes it easier to find.

- **Publish a street only with evidence that it is a workplace.** Everything else shows
  the name, specialty, city, state and ZIP, and "Exact address not shown": no street,
  pin, exact coordinates, directions or distance.
- **If it looks like a home, hide the phone and fax too.**
- **Unknown is hidden.** An organization NPI alone is not evidence, since a one-person
  company can be at home. Two people with one surname are not unrelated.
- **The database enforces it,** for every table, function and job. A page may never be
  the only thing hiding an address. Originals sit where only the server can read them.
- **Anyone may say "This is my home address"** without signing in. It hides at once and
  the owner reviews it. Showing a street again takes the practice itself or the owner.
- **Never put an individual's address in this repository,** a job log, a report or a
  screenshot. Jobs print counts and towns.

The evidence, how it was tested and how often it is wrong: `docs/home-addresses.md`.

## Extra care

Get a `high` code review and the owner's go-ahead for any change to sign-in, roles,
public field lists, patient data, migrations, or what an AI model is sent.
