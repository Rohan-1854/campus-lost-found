# Public and private fields

This is the written statement the specification asks for: exactly which details are public
and which are private, in language the security office can check. The same list is shown
in the app at `/privacy`.

## Shown on the public found-items board

Only items that are **with security** (in storage, or with an owner's visit booked) appear.

| Detail | Notes |
|---|---|
| Item photos | Taken by the finder and the security desk. Location data removed. |
| Short name, type, colour, brand, general description | The finder is told to describe the outside only. |
| Campus place where it was found | The block or area, not the exact spot. |
| Date found | The day only, not the time. |
| Security office holding it, with opening hours | So the owner knows where to go. |
| Reference code | For example `LF-2610-0042`. |

## Never shown publicly

| Detail | Who can see it | How long it is kept |
|---|---|---|
| Hidden identifying details, verification questions and answers | Security officers, admins | Encrypted (AES-256-GCM), stored in a separate collection |
| Photo of the exact spot where it was found | Security officers, admins | With the item record |
| Exact spot and time found | Finder, security officers, admins | With the item record |
| Finder's name, registration ID, phone | Security officers, admins | With the item record |
| Storage shelf or bin, condition notes | Security officers, admins | With the item record |
| Lost-item reports and the owner's own photos | The owner, security officers, admins | Until the owner closes the report |
| Visit bookings and what the claimant wrote | The claimant, security officers, admins | With the visit record |
| Handover log: live photo, name, registration ID, phone, department, hostel, room | Security officers, admins | Encrypted; deleted after the retention period (365 days by default, set by admin) |
| Custody record | Security officers, admins; the finder sees a summary | Permanent and append-only |

## Never collected

- GPS location inside photos (stripped in the browser, and again on the server with sharp).
- Home addresses (department, hostel and room are used instead).
- Passwords (sign-in is a one-time code sent to the college email).

## How this is enforced

- The public board is built by `publicItemView` in `server/src/serializers/item.js`, an
  allow-list of fields. Private details live in the `privatedetails` collection, which the
  board code never queries.
- `server/tests/privacy.test.js` creates an item in **every** status with secret marker text
  in its hidden details and checks every public and student-facing endpoint. It fails if
  the marker or any private field name appears.
- Private photos are served from `/media/private/...` only to security officers and admins.
- Every view of hidden details or a handover record is written to the append-only audit log.
