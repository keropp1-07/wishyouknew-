WISH YOU KNEW: setup guide

What is in this folder
index.html, style.css, app.js     the public site (wall, history, writing panel, song search with covers)
admin.html, admin.js              the page where you review messages and reply to them (log in required)
about.html, terms.html            the About page and the Terms and privacy page
config.js                         where you paste your two Supabase values
schema.sql                        the database setup, run once

How it works
Anyone can add a message. Every new message is checked by the database. If it looks risky (mentions hurting someone or themselves, an email address, a link, a phone number, or strong language) it is held back and does not show on the wall until you approve it. Everything else goes live straight away. You can hide any live message later from the admin page. Nobody can edit or delete a message from the site, including you. Hiding is the only way to take one down, and you can bring it back.

Setup (about 15 minutes, all free)

1. Make the database
   Go to supabase.com, make an account and create a new project. Pick any name and a database password, and save that password somewhere.

2. Make your admin login
   In your project, open Authentication, then Users, then Add user. Put in your email and a password. Tick the box that auto confirms the email.
   Then go to Authentication, Sign In / Providers (or Settings), and turn OFF "Allow new users to sign up". This stops strangers making accounts.

3. Run the setup file
   Open schema.sql in a text editor. Near the bottom, change YOUR-EMAIL-HERE to the exact email you used in step 2. Copy the whole file, open SQL Editor in Supabase, paste it in and press Run. It should say success.

4. Paste your two values into config.js
   In Supabase go to Project Settings, then API. Copy the Project URL and the anon public key into config.js, replacing the two YOUR- placeholders. The anon key is meant to be public, it is safe to put on the site. Never use the service_role key here.

5. Put the site online
   Easiest way: go to app.netlify.com/drop and drag this whole folder onto the page. You get a link straight away. GitHub Pages also works if you prefer.

6. Check it works
   Open your link, write a message and it should appear on the wall. Then try one with a link in it, like https://example.com. That one should NOT appear. Go to your-link/admin.html, log in, and you will see it under Needs review.

Using the admin page
Replying: every message on the admin page has a reply box. Press Send reply and your reply shows on the wall under that message, marked as from the dev. Only you can reply. To remove a reply, empty the box and press the button.
If you set the site up before replies existed, run the new schema.sql again in the Supabase SQL Editor (it is safe to run twice). Remember to keep your own email in the last line.
Needs review: held messages. Approve puts one on the wall, Hide keeps it off.
Live: everything on the wall. Hide takes one down.
Hidden: things you hid. Approve brings one back.
All: everything, with a search box.
The page checks for new held messages every minute while it is open. Flagged messages that mention hurting someone or themselves are shown in red.

Things to know
The automatic check is a simple word and pattern filter. It will miss some things and it will sometimes hold a harmless message, so look through the Live tab now and then too.
The 20 second wait between messages is only in the browser, so someone determined could still spam it. If that happens, tell me and we can add a proper limit.
Song search uses Apple's free iTunes search, so there is no key to set up. Results come with cover art and a 30 second preview. A pasted Apple Music link fills in the song automatically. Spotify and YouTube links work too when the site is allowed to read them, and if not the person searches by name instead.
You (as the Supabase project owner) can still delete rows in the Supabase dashboard if you ever really need to. The website itself cannot.
Messages are anonymous. The site stores no names, emails or IP addresses for people who write.
