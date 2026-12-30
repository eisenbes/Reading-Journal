# Bookshelf

A personal phone app for logging books: star rating, thoughts, genre, keywords, trigger warnings, cover art, and year-to-year comparison.

## How it runs

- `index.html` is the whole app. It is hosted on GitHub Pages.
- Book search and automatic covers come from [Open Library](https://openlibrary.org) (free, no key).
- Sign-in and storage use [Supabase](https://supabase.com). The tables and privacy rules are in `supabase/schema.sql`: each person can only read and change their own books, keyword lists and saved covers. Feedback can only be read by an admin, and who is an admin is set by hand in the database (see the note in that file).
- `supabase/functions/fetch-cover` is a small helper that runs on Supabase. It fetches a cover from a link, because a web page may not copy pictures from other sites itself. Only signed-in readers can use it. Its tests run with `deno test supabase/functions/fetch-cover/`.
- `supabase/functions/delete-account` is a second helper. It deletes one account that nobody has used for 30 days, with its books and saved covers. It works only for an admin, and the database checks both rules itself. Its tests run with `deno test supabase/functions/delete-account/`.
- `scanner/` reads barcodes on phones whose browser cannot do it by itself, such as iPhones. See the note in that folder for where it comes from.
- If `SUPABASE_URL` / `SUPABASE_KEY` in `index.html` are empty, the app still works, saving books on the phone only.

## Versions

- `main` is the live version.
- Every change is made on its own branch and proposed as a pull request, with a note on what changed and why.
- Finished stages are kept as `versions/v1`, `versions/v2`, ... branches so any of them can be restored.

| Version | What it is |
| --- | --- |
| v1 | First version, built as a Claude artifact |
| v2 | Standalone website: Open Library search with automatic covers, Supabase sign-in and sync, installable on Android |
| v3 | Audiobooks: "Read or listened" choice, headphones and CD stack on the shelf, read vs listened by year |
| v4 | Import from Goodreads (library export CSV) |
| v5 | Fill in genres (Open Library + Google Books lookup), pick a genre on a grey book |
| v6 | Shelf shows one year at a time; 24 genres; 5x5 genre grid with "Other" for your own genres |
| v7 | Goodreads books with no "date read" go under "No date" instead of the year you added them; better genre lookup (series, cleaner titles) |
| v8 | "Fill in ISBNs and covers" box on the Shelf page finds missing ISBNs, covers and page counts by title and author |
| v9 | The shelf is a bookcase that grows a shelf at a time through the year; series lie flat together; ‹ › to flip between years; Library of every year on the Years page |
| v10 | Backup file you can download and restore, password reset by email, loads any number of books; bookcase on the Shelf page only, with rating and thoughts higher on the form; "Date my books" gives undated books a year |
| v11 | Want to read, Reading now and Did not finish; rereads; quarter-star ratings; yearly goal; series pile together with dashed outlines for missing books; every bookcase of two or more shelves has a top |
| v12 | Spines are as thick as the book is long: a 100-page book is thin, a 1,000-page book is clearly thicker, standing or lying in a series pile. On a computer, pointing at a book shows its cover |
| v13 | "Find a copy" on books you want to read: links to search libraries (Libby, OverDrive, WorldCat), independent bookstores and the larger chains |
| v14 | "Date my books": quick buttons near the top for books without a date |
| v15 | Every book has its own Series and Number; searching for a series shows all of it in order with the missing numbers; "Sort my series" suggests series online, or lets you pick books and number them together |
| v16 | "Tidy up" page for dates, ISBNs and covers, genres and series, each with a count; the Shelf page keeps one slim line that you can hide |
| v17 | The Shelf is the home page: tapping the title on any page goes back to it, on this year with any search cleared |
| v18 | The app is called Bookshelf (it was Reading journal). The web address and everything saved stay the same |
| v19 | Wrap-up page for every year: totals, that year's bookcase, favorites, standouts, series, a comparison with the year before and what's next, plus a picture to save or share |
| v20 | A welcome page for first-time readers, with an example bookcase and an optional Goodreads import with step-by-step instructions; the Tidy up page says what it is for |
| v21 | "Send feedback" at the bottom of most pages, and an Admin page, for the person who runs the app, with the feedback, totals and the list of accounts |
| v22 | Admin has its own tab next to Years, on admin accounts only, with the number of new messages |
| v23 | The Shelf page shows a year's books as a grid of covers with the rating under each, instead of one long list; books without a cover get a plain one with title and author. Coming back from a book returns to the same spot |
| v24 | Add a cover from a link: paste the address of a picture, or of the book's page on a site like Goodreads, and the app saves its own copy. On the edit form and on the list of books without covers |
| v25 | "Show me how" at the top of the list of books without covers, and on the book form: a short animation of finding a cover on Google Images and copying its link, with the steps written out. The "Add cover photo" button is gone; covers already added that way stay |
| v26 | "Search for book cover" opens Google Images in a new tab, already searching for that book; the box for the link is waiting on return |
| v27 | Two readers can both save the same Goodreads book; signing out saves waiting books first and asks before losing any; the top of the page says how many books are not saved yet |
| v28 | Adding a book that is already on the bookshelf asks whether it was read again, is a different edition, or was a mistake. Each read has its own dates, rating and thoughts on the book's page, and a finished reread puts another copy, marked "2nd read", on that year's shelf. The finish date starts blank, and saving a finished book without one asks for it |
| v29 | The Admin page marks accounts nobody has used for 30 days, lists them on their own, and lets an admin delete one after a warning. Nothing is deleted automatically |
| v30 | An Account page with a name, all-time book stats, the import and backups; a list of everything the app can do; a "What's new" note after a release; a road map |
| v31 | Spines take their colors, lettering and art from each book's cover, with a switch back to colors by genre |
| v32 | On phones, "Paste cover" takes a picture copied from Google (or a link), because phones do not offer the picture's address. "Show me how" plays its own animation on Android, on iPhone and iPad, and on computers. Links to Google's results are followed to the picture when they name it, and explained when they do not |
| v33 | Security update |
| v34 | The Years tab is now the Library: a bookcase for every year in a ring to walk around. Tapping the one in front opens that year on the Shelf; the goals, wrap-up and comparison are below |
| v35 | The Admin page shows the time of each account's last visit |
| v36 | "I finished it" opens a well-done screen with stars to tap, then an optional form (rating, hours listened, thoughts, keywords, trigger warnings, genre, date). The book's pages riffle back to the front and it goes to its place on the shelf; an audiobook's CD goes into its case. Audiobooks on the Shelf are CD cases, thicker for longer ones, and have a length (`minutes` on the book) |
| v37 | Scan a book’s barcode to add it, with a list of the last 100 scans. On admin accounts only while it is tested, from the Add book page |
| v38 | "Pick my next read": a button at the top of Want to read, and an offer after finishing a book, that picks a random book from the list. There are four versions (book wheel, genre wheel, whole list, genre then book); the Admin page chooses which one is live for everyone (`app_settings` in the database, book wheel until one is chosen) |
| v39 | "Filter & sort" button above the Shelf's lists: sort by date, title, author, page count or rating; filter by genre, length, author and rating; finished books from all years together. The sort is remembered on the device (`rj-sort-v1`), filters clear on leaving the list. The "Colors by genre" switch is gone, so spines always look like real books, with the genre band at the foot |
| v40 | "Where to get it" replaces "Find a copy", on books you want to read and in Pick my next read. Links to Barnes & Noble and Books-A-Million by ISBN, with a title search as the fallback, and title searches at 2nd & Charles and Half Price Books. Local bookstores, the local library and Libby are still "Coming soon" |
