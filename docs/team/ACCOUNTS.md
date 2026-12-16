# Accounts: income and expenses

For whoever keeps the books (people with **Accounts** access).
Open **Accounts → Income & expenses**: https://app.lynvo.studio/admin/accounts/ledger

The figures are there to help plan. The CA prepares or checks the actual filings.

## What comes in by itself

You don't enter these. They show an **Auto** tag:

| Source | Shows up as | When | To change it |
| --- | --- | --- | --- |
| A payment recorded on a LYNVO invoice | Income, "Invoice payments" | The date of the payment | Open the invoice and edit the payment |
| A Payroll line marked **Paid** (salary, stipend, bonus, commission and so on) | Expense, "Salaries & stipends" | The pay date, or the day it was marked paid | Open Payroll for that month |

A Payroll **deduction** lowers the salary cost. Pay that is pending, scheduled or on hold doesn't count until it is marked Paid.

**Don't add these by hand as well**, or they will be counted twice.

Filter by source with **Invoice payments (auto)**, **Salaries paid (auto)** or **Manual entries**.

## Add an expense from a bill (AI)

1. Open **Add an expense from a bill (AI)**.
2. Drop in the vendor's PDF invoice or receipt. A clear photo (JPG, PNG or WebP) also works. The limit is 5 MB.
3. Wait a few seconds. The AI fills in the vendor, GSTIN, bill number, date, total, GST, TDS, category and a short description.
4. **Check every field against the bill**, especially the total, the GST and the date. Then press **Add entry**.

The bill is kept with the entry: open **Edit → View bill** to see it. It's private, so only people with Accounts access can open it. Deleting the entry deletes the bill too.

If the PDF is a scan with no text in it, the AI can't read it. The file is still kept; fill in the details by hand. To start again, press **Use a different file**.

## Add anything else by hand

Use **Add income or expense by hand** for anything else. That covers cash expenses, bank charges, income that didn't come through a LYNVO invoice, and earlier months or years.

## For the CA

**Accounts → Export** downloads the whole ledger as CSV. The "Source" column says where each line came from: an invoice payment, Payroll, or a manual entry (with or without a bill attached).
