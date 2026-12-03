# Storage and costs

*Written 2026-12-04. Prices are from the providers' public pages on that date and change; recheck before committing money.*

## Where each kind of data lives

| Data | Where | Size drivers |
|---|---|---|
| Accounts, trips, bookings, expenses, notes, photo records | Postgres (Supabase database) | Tiny. Text rows: a heavy user is well under 5 MB. |
| Wallet files (passports, tickets) | Private storage bucket `documents`, encrypted per user | Few files per user, usually under 20 MB in total. |
| Shared trip photos (originals) | Same private bucket, under `photos/<trip>/` | **This is the only data that grows fast.** 3 to 8 MB per phone photo. |
| Photo previews (480 px JPEG) | Same bucket, 20 to 60 KB each | About 1% of the original. |

Everything private, served only through the API after a membership check. Nothing is public.

## What stops it growing without limit (built)

1. **Original is stored once, byte for byte.** No recompression, so a download is identical to the upload (same SHA-256). Quality is never traded for space.
2. **De-duplication.** The same file shared twice by two people in one trip is refused (409), so the trip holds one copy.
3. **Per-person quota.** Each person's shared photos count against `PHOTO_QUOTA_BYTES` (default 2 GB). Over it, uploads stop with a clear message. Deleting a photo frees the space immediately.
4. **Per-file cap.** `PHOTO_MAX_BYTES` (default 40 MB) blocks stray videos or huge files.
5. **Nothing is uploaded automatically.** Only photos a person picks, or the "everything from the trip dates" choice, so volume follows intent.
6. **Clean-up.** Leaving a trip can remove your photos; deleting an account removes your files and the files of trips you own; removing a photo deletes both files.
7. **Previews for grids.** Browsing uses 20 to 60 KB previews, not originals, which keeps bandwidth (the second cost) low.

## Cost model

Assumptions: one phone photo is 4 MB on average; each shared photo is later saved by 3 other members (so original bandwidth is 3x the stored size); browsing previews add about 1%.

| Scenario | Stored | Supabase (Pro: 100 GB included, then $0.021/GB-month; egress 250 GB included, then $0.09/GB) | Cloudflare R2 ($0.015/GB-month, first 10 GB free, egress free) |
|---|---|---|---|
| 100 users each at the 2 GB cap | 200 GB | Base plan plus about $2.1/month storage; downloads about 600 GB/month if all used, about $31 egress | about $3/month, $0 egress |
| 1,000 users, average 0.5 GB used | 500 GB | about $8.4/month over quota; egress is the risk | about $7.4/month, $0 egress |
| 10,000 users, average 0.5 GB used | 5 TB | about $103/month storage plus egress | about $75/month, $0 egress |

Per-user, a full 2 GB quota costs about **$0.03 to $0.04 per month** to store. The cost that can surprise is **egress**, not storage: each download by a friend is billed on Supabase beyond the included 250 GB, and free on R2.

## Recommendation: one rule that caps cost, one provider move

**The rule: storage is a quota that follows the plan, with originals kept and nothing recompressed.**
- Free: 2 GB of shared originals per person (about 400 photos).
- Premium (the A11 subscription): 50 GB, priced at several times the roughly $0.75/month it costs to store.
- Past quota the person can still view and download everything others shared; they just cannot add more until they delete or upgrade. Departing members and deleted accounts release their space.
- Free users' trips keep originals for 12 months after the trip ends; before deletion the app offers "Save everything to your phone". (Not built yet; the quota alone already bounds growth, this only keeps abandoned trips from sitting forever.)

**The provider move: keep Supabase for the database and sign-in; put photo and document files on Cloudflare R2 when egress or storage nears the Supabase plan's included amounts.** R2 is cheaper per GB and has no egress charge, which fits "highest quality, cheapest rate" because original-quality downloads are the heavy traffic. The code reads and writes files through one module (`services/document_files.py`, `services/photo_files.py`), so the move is a change in those files plus keys, with a one-off copy of existing objects. Until then, Supabase Pro covers the first 100 GB and 250 GB of egress; a Free-tier project is too small (1 GB) for this feature and should be on Pro before real users share photos.

Not worth doing: recompressing originals (saves 30 to 60% but breaks the identical-quality promise), or deleting photos silently.

## Built: quota follows the plan
Premium raises the per-person photo quota (`PREMIUM_PHOTO_QUOTA_BYTES`, 50 GB); see [Premium and costs](product/features/premium-and-costs.md). `GET /admin/costs` reports stored bytes and an estimated storage cost.

## Open items
- Premium limits and prices depend on the A11 subscription work.
- Retention after trip end is a product decision not yet built.
- Verify the R2 and Supabase rates on the day the choice is made.
