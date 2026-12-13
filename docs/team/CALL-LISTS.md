# Call lists: calling through an Excel sheet

When you're given a sheet of numbers to call (from an event, a directory, a client, research), it goes
into LYNVO OS as a **call list**. You work down it, mark every row, and the good ones become leads in
the CRM. Nobody has to keep a separate Excel file up to date.

Open **Sales & CRM → Call lists (Excel)** (<https://app.lynvo.studio/admin/growth/lists>).

## 1. Upload a sheet

1. Drop the `.xlsx` or `.csv` file on the box, or press **Choose file**. (Old `.xls`: open it in Excel or
   Google Sheets and *Save as* `.xlsx` first. From Google Sheets: *File → Download → .xlsx*.)
2. If the file has several tabs, pick the **Sheet**. If the column names aren't in the first row,
   choose the right row under **Column names are in row**.
3. Check **Which column is which?** We guess Person's name, Business name, Phone, Email and City. Fix
   any wrong guess. Every other column (Notes, Address, Category…) is kept and shown on each row.
4. Give the list a name, choose who it's for under **Give it to**, and press **Create list**.

Up to 5,000 rows per list. Bigger sheets: split them.

## 2. Work through it

Each row shows the name, the number as a **tap-to-call** link, a **WhatsApp** link and the email. Press
**All columns** to see everything from the sheet.

After each call, tap a **marker**:

| Marker | Use it when |
| --- | --- |
| **No answer** | Didn't pick up, switched off, busy |
| **Called** | You spoke, but they haven't decided |
| **Interested** | They want to know more, a quote or a meeting |
| **Follow-up** | Call back later. A **Call back on** date appears (tomorrow by default); change it |
| **No** | Not interested |
| **Wrong no.** | Wrong or dead number |

Tap the same marker again to clear it. Type what they said in the **Note** box (it saves when you
click away or press Enter).

**Add to CRM** turns the row into a lead (status *Follow-up*, with your note and all the sheet's
columns). If a lead with the same phone number already exists, the row is linked to it instead of
making a duplicate. Do this for everyone who's **Interested**, then carry on in the CRM.

## 3. Stay on top of it

- The chips at the top filter the list: **Call back today** shows follow-ups that are due.
- The progress bar on the Call lists page shows how much of each list has been worked.
- **Export CSV** downloads the original columns plus marker, note and call-back date: handy for a
  client or for Excel.
- **WhatsApp this list** (if you have WhatsApp access) sends an approved template to everyone on it,
  skipping *No* and *Wrong no.* rows. See [WHATSAPP.md](WHATSAPP.md).
- **List settings:** rename, give it to someone else, archive when done, or delete.

## Who sees which lists

You see the lists given to you and the ones you uploaded. Partners and admins see all of them.

## Calling tips

- Best hours for businesses in India: 11 am–1 pm and 3–6 pm. Avoid Monday mornings.
- Say who you are and why in the first ten seconds: *"Hi, this is Vidya from LYNVO, a web studio
  in Goa. I noticed you don't have a website yet. Do you have two minutes?"*
- Always offer to send details on WhatsApp. Log it in the note.
- If someone says not to call again, mark **No** and write "do not call" in the note.
