/**
 * How the site presents itself inside a college website. Set these in web/.env (or on the host)
 * before building; see docs/INTEGRATION.md.
 *
 *   NEXT_PUBLIC_COLLEGE_NAME   "Lovely Professional University"   shown in the header and footer
 *   NEXT_PUBLIC_COLLEGE_URL    "https://www.example.edu"          the "Back to the college website" link
 *   NEXT_PUBLIC_COLLEGE_LINK_LABEL  "UMS"                         optional text for that link
 *                                                                 (default "<college name> website")
 *   NEXT_PUBLIC_BRAND_COLOR    "#1f4e8c" (quoted) or 1f4e8c        main colour, to match the college site
 *   NEXT_PUBLIC_HELP_EMAIL     "lostfound@example.edu"            shown in the footer
 */
/** "#1f4e8c" or "1f4e8c" (in a .env file a bare # starts a comment, so either quote it or leave the # out). */
function brand(v: string | undefined) {
  const hex = (v ?? "").trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}` : "";
}

export const site = {
  collegeName: process.env.NEXT_PUBLIC_COLLEGE_NAME?.trim() || "",
  collegeUrl: process.env.NEXT_PUBLIC_COLLEGE_URL?.trim() || "",
  brandColor: brand(process.env.NEXT_PUBLIC_BRAND_COLOR),
  helpEmail: process.env.NEXT_PUBLIC_HELP_EMAIL?.trim() || "",
};

/** Text of the link back to the college website (top strip and footer). */
export const collegeLinkLabel =
  process.env.NEXT_PUBLIC_COLLEGE_LINK_LABEL?.trim() ||
  (site.collegeName ? `${site.collegeName} website` : "College website");

/** "Student services" line under the logo. */
export const serviceLine = site.collegeName ? `${site.collegeName} student services` : "Campus student services";
