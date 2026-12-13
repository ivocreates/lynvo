# Leads and clients

How to find, filter and import leads, and how client bills and reminders work in LYNVO OS.

## Every business is in the CRM once

Each lead is recognised by its phone number, email, website and business name with town. If you add or import
a business that's already there (even spelt slightly differently, or with the number written another way), you
don't get a second copy: you're taken to the existing lead and any new details are added to it.

A client with several projects is still **one** lead or client. Add each project as a **deal**
(Sales → Deals &amp; projects).

## Finding leads

**Sales → Leads** ([https://app.lynvo.studio/admin/crm/leads](https://app.lynvo.studio/admin/crm/leads)).

- **Quick filters** at the top: *International*, *India*, *Has phone*, *Has email*, *No website*, *Due today*,
  *Never contacted*, *High priority*, *Open only*, *Mine*. Click one to turn it on, click again to turn it off.
  They combine, so *India* + *Has phone* + *No website* gives local businesses to call about a new site.
- **All filters** opens the rest: stage, priority, country, source, owner, brand, researched or not, added this
  week or month, must have / is missing, and sorting.
- A filtered page's address can be bookmarked or sent to someone.
- **Export these (CSV)** downloads exactly what you're looking at, for Excel.

## Archiving: hide leads that won't go anywhere

Closed, not reachable, declined or low-chance leads can be **archived** so the list only shows people worth
calling. Archived leads disappear from Leads, the pipeline, Call mode and the follow-up counts, but they're kept:
they still stop the same business being added again, and they can be restored.

- One lead: open it → *Hide this lead* → pick the reason (Closed / lost, Not reachable, Declined, Low chance /
  skip, Other).
- Many: tick them → *Archive as…* in the black bar.
- All lost leads at once: *Hide N lost* at the top of the Leads page.
- See them: the *Archived* quick filter. Tick and press *Restore*, or *Restore to active leads* on the lead.
- Rows marked **Skip** in an imported sheet are archived automatically.

## Doing things to many leads at once

Tick the boxes on the left (or the top box for the whole page). A black bar appears: set the stage, give the
leads to someone, set the priority, or mark them *Call today*. Admins can also delete.

## Importing an Excel sheet

At the bottom of the Leads page, **Import from Excel or CSV**:

1. Drop the `.xlsx` or `.csv` file. If it has several sheets, tick the ones that are lists of businesses.
2. Check the column guesses (business name, contact, phone, email, website, city, country, industry,
   priority). Only the business name is required.
3. Leave *Keep every other column* ticked so notes and extra columns are saved on each lead.
4. Pick the source, brand and owner, then **Import**.

The report says how many were new and which ones matched leads already in the CRM, and why (same phone,
email, website, or name and town). India or abroad is worked out from the town and phone number.

## Admins: Data &amp; duplicates

**Sales → Lead data &amp; duplicates** ([https://app.lynvo.studio/admin/crm/data](https://app.lynvo.studio/admin/crm/data)):

- **Possible duplicates** from older data: tick the record to keep and press *Merge*. Calls, notes, WhatsApp
  chats and list rows move to it.
- **Export all leads**.
- **Delete in bulk**: paste a filtered Leads link (or leave it blank for all), type `DELETE`, confirm. Export
  first if you might want them back.
- **Recent data changes**: who imported, exported, merged or deleted, and when.

## Clients, bills and reminders

**Clients &amp; billing → Client accounts** ([https://app.lynvo.studio/admin/clients](https://app.lynvo.studio/admin/clients)) shows what
each client owes, what's overdue, and their maintenance plan. Filters: *Owe money*, *Overdue*, *On maintenance*,
*In free period*.

On a client, **Billing account** has:

- Every quote and invoice with its **due date** (red when overdue), payments and receipts.
- **Send a reminder**: pick the invoice and the channels, press *Send reminder now*.
- **How they pay &amp; hear from us**: the payment methods they're allowed to use (bank transfer, UPI, cheque,
  cash, card), their preferred one, and whether bills and reminders go by email, WhatsApp or SMS.
- **Maintenance &amp; plans**: free for 3 months after go-live, then billed monthly, quarterly, half-yearly or
  yearly. Invoices are raised and sent automatically.
- **Messages sent**: every invoice notice and reminder, by which channel, and whether it went.

Clients see their bills, due dates and **how to pay** (only their allowed methods, with a UPI pay button on
phones) in their portal.

Automatic reminders go every morning at 9:00: 3 days before the due date, on the day, and 3, 10 and 30 days
late. The wording is in **Payment reminder messages**.
