# Admin guide (one page)

For the person running Lost & Found for the campus. Sign in with your admin email; you land on
**Overview**.

![Admin overview](img/admin-home.png)

---

## First week

1. **Campus setup > Security offices:** set each office's real **Opens** / **Closes** time,
   **Phone**, **Minutes per visit** and **Visitors per time slot**.
2. **Campus setup > Places:** check the list of buildings. To add many at once (hostels, for
   example), use **Import places** (*Add many places at once*): paste the list, check the **Preview**, import.
   Choose which office each place hands in to (**Finders hand items in at**).
3. **Campus setup > Item types:** match the list to what your desks actually see, with
   **Hidden-detail ideas for finders** (for a wallet: "the amount of cash", "cards inside").
4. **Users > Add a person:** add each security officer with role *Security officer* and their
   **Office**. They can sign in even without a college email.
5. **Users > Send me a test email:** check it arrives and isn't in spam.

![Campus setup](img/admin-campus.png)

## Every week (10 minutes)

- **Audit:** the check at the top runs by itself and should say **All records intact**. If it says *A record was altered*,
  someone changed the database directly: don't fix it yourself, keep the screen and tell IT.
- GitHub > *Actions*: the latest **Daily database backup** and **Uptime check** runs are green.
- Glance at **Reports > Needs attention** on the overview: items close to the disposal limit,
  failed verifications.

![Audit log](img/admin-audit.png)

## Every month

**Reports** (30 days): share the **Return rate**, **Median time to return** and **Failed
verifications** with the security office. **Where things are found** and **When things are found**
show where posters or extra bins would help.

![Reports](img/admin-reports.png)

## People

![Users and roles](img/admin-users.png)

| Situation | What to do |
|---|---|
| New officer | **Add a person**, role *Security officer*, choose their office |
| Officer moves desk | Change their **Office** |
| Officer leaves, or someone abuses the site | **Disable** (signs them out everywhere at once, stops their alerts). **Enable** brings them back |
| Lost phone | **Disable**, then **Enable**: every session on every device ends |
| Second admin | **Add a person**, role *Admin*. Keep at least two admins |

You can't disable your own account, and officers can't approve their own claims.

## Rules (Campus setup > Rules)

How many hours a finder has to hand an item in, how many days before an item counts as unclaimed,
how long handover photos and personal details are kept, and how many days ahead owners can book. Change them only with the security office's agreement, and
keep the retention period the same as the one in the privacy notice.

## When something goes wrong

- **You get a "Site error" email:** forward it to whoever maintains the code. One email per error
  every 30 minutes at most.
- **The uptime check fails:** open Render > *Logs*. Common causes are in docs/LAUNCH.md >
  Troubleshooting.
- **Someone says their item was handed to the wrong person:** open the item's **Handover record**
  (live photo, ID details, officer) and the **Audit log**, and take it to the security office.
