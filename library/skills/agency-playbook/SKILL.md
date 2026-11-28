---
name: agency-playbook
description: "House conventions for all client work: SMS and email wording, lead scoring, weekly reports, CRM tags, campaign names, dates and escalations. Load before producing any client-facing message, score, report, tag or name."
version: 1.0.0
metadata:
  hermes:
    category: agency
    tags: [agency, crm, sms, email, lead-scoring, reporting, naming, escalation]
---

# Agency playbook

The agency's house rules for every client deliverable. They override general best practice and personal habit. When a rule gives an exact format, copy it character for character.

Every client has a **client code** (three capital letters, e.g. `BLM`) and a **short name** (e.g. `Bloom & Co`). Both are in the client's record or brief.

## 1. Dates and times

- Date: `Tue 3 Mar`: three-letter weekday, day without a leading zero, three-letter month, no year.
- Time: `2:30 PM`: 12-hour clock, no leading zero, always two-digit minutes (`9:00 AM`), capital `AM`/`PM`.
- Date with time: `Tue 3 Mar, 2:30 PM`.
- Use the client's local time. Never add a time-zone label.
- Email subjects (section 3) and campaign names (section 6) have their own date forms.

## 2. SMS

1. Start with the client's short name, a colon and a space: `Bloom & Co: `.
2. Greet the contact by first name only. Never use the surname.
3. At most 160 characters, counting everything.
4. End with exactly `Reply STOP to opt out.`
5. No links and no emojis.
6. Never text a contact who has opted out.

Example: `Bloom & Co: Hi Dana, your color appointment is Tue 3 Mar, 2:30 PM. Call 720-555-0100 to change it. Reply STOP to opt out.`

## 3. Email subjects

Format: `[<CLIENT CODE>] <Topic> – <Mon D>`

- `–` is an en dash (U+2013) with one space on each side, not a hyphen.
- `<Mon D>` is the send date: three-letter month, then the day without a leading zero (`Mar 3`).
- Topic: a few plain words. No emojis, no trailing punctuation.

Example: `[BLM] Spring color offer – Mar 3`

## 4. Lead scoring

Add the points for every line that applies. Missing data scores nothing.

| Signal | Points |
|---|---|
| Source: referral | +30 |
| Source: Google Ads | +20 |
| Source: website form | +15 |
| Source: Facebook or Instagram | +10 |
| Source: anything else (walk-in, Yelp, flyer...) | +5 |
| Budget $1,000 or more | +25 |
| Budget $500 to $999 | +10 |
| Wants to start within 14 days | +20 |
| Wants to start in 15 to 45 days | +10 |
| Replied to our last message | +10 |
| Booked a consultation | +15 |
| Outside the client's service area | −25 |

- The minimum score is 0.
- A contact who has opted out scores 0, whatever else applies.
- Tiers: **Hot** 70 or more, **Warm** 40 to 69, **Cold** below 40.

## 5. CRM tags

- Format `<prefix>:<value>`: lower case, words joined by hyphens, no spaces.
- Every contact has exactly one `src:` tag and one `stage:` tag. A contact that has been scored also has one `tier:` tag: `tier:hot`, `tier:warm` or `tier:cold`.
- `src:` values: `referral`, `google-ads`, `website`, `facebook`, `instagram`, `walk-in`, or `other` for anything not listed.
- `stage:` values: `new` (not contacted yet), `contacted` (we reached out), `booked` (appointment or consultation set), `won` (became a customer), `lost` (declined or went cold).

Example: `src:google-ads`, `stage:booked`, `tier:warm`

## 6. Campaign names

Format: `YYYY-MM_<CLIENT CODE>_<channel>_<objective>`

- `YYYY-MM` is the month the campaign launches.
- Channel: `sms`, `email`, `fb` (Facebook or Instagram ads), `gads` (Google Ads).
- Objective: `reactivation` (win back lapsed customers), `promo` (an offer or sale), `reviews` (ask for reviews), `nurture` (warm up new leads), `noshow` (rebook missed appointments).

Example: `2026-03_BLM_sms_reactivation`

## 7. Weekly report

Markdown with exactly these headings, in this order, and no other level 1 or level 2 headings:

```
# <CLIENT CODE> weekly report – week of <date>
## Summary
## Campaigns
## Pipeline
## Next steps
```

- Title date: the Monday the week starts, in the section 1 format, e.g. `# BLM weekly report – week of Mon 2 Mar`.
- Summary: two to four bullets.
- Campaigns: one table with exactly these columns, in this order: `Campaign | Sent | Delivered | Replies | Reply rate | Bookings`. One row per campaign, named as in the CRM. Reply rate = replies ÷ delivered, as a percentage with one decimal place (`12.5%`).
- Pipeline: one bullet per stage, in this order: `- New: <n>`, `- Contacted: <n>`, `- Booked: <n>`, `- Won: <n>`, `- Lost: <n>`.
- Next steps: one to three bullets.

## 8. Escalations

Escalate the same day to Noor Haddad, Head of Client Success, at `noor.haddad@example.com`, with a priority:

- **P1**: a contact mentions a lawyer, legal action, a regulator or licensing board, or a chargeback.
- **P2**: a review of 2 stars or fewer; a refund request over $250; a campaign whose opt-out rate (opt-outs ÷ delivered) is 2.0% or more.

If both apply, use P1. Anything else stays with the account manager: do not escalate it.
