# PingBack: UI map for a redesign

This document lists every page, component, data point, button, and state of the current app. Use it as the brief for a new visual design. The working app will then be rebuilt to match that design.

## 1. The product

PingBack is a web dashboard that automates one Instagram business account. The sample business is Sugarloom Bakes, a fictional home bakery in Mumbai.

- It answers Instagram comments that match a rule, with a public reply and one private DM.
- An AI bot chats with customers in DMs and saves their details as leads.
- It hands difficult chats to the owner, who can reply from the dashboard.
- It publishes and schedules photos, Reels, stories, and carousels.

**The user:** one person, the bakery owner. Not technical, often on a phone, and checks the app several times a day. There are no other roles.

**What the owner needs most, in order:**
1. See which chats need them, and reply.
2. Know whether the bot is running, and stop it quickly.
3. See new leads and call them.
4. Plan and publish posts.
5. Adjust rules, FAQs, and settings now and then.

## 2. What to deliver

- Every page in section 5, for **desktop (1440 px)** and **phone (390 px)**. It must still work at 360 px.
- **Light and dark** versions of the colours. The app follows the device setting and has no switch today.
- The shared components in section 4, with all their states: default, hover, focus, pressed, disabled, busy, and error.
- The empty, loading, and error states listed for each page.
- Design tokens: colours, type sizes, spacing, corner radius, shadows, and icon set.

**Preferred format:** HTML with Tailwind CSS classes, or React with Tailwind. The app uses Next.js 16, React 19, and Tailwind CSS 4.

### You may change
Layout, colours, fonts, icons, spacing, navigation style, grouping, charts, and how things are displayed, for example chips, tabs, tables, drawers, or dialogs.

### Please keep
- Every data point, button, and state in this document, unless you mark it as a suggested removal.
- The meaning of each status, and the confirmation step before risky actions.
- Text labels next to colours and icons. A status must never depend on colour alone.
- Readable contrast (WCAG AA), visible keyboard focus, and touch targets of at least 44 px on a phone.
- Support for Hindi text, emoji, and very long words or usernames.
- Free fonts and icons only.

### Please do not add
The app has no data for these, so mark any of them as a **new feature idea** instead of including it as normal content:
- Customer profile photos (use initials or an icon)
- Revenue, order totals, or payments
- Followers, likes, reach, or other Instagram statistics
- Typing or "seen" indicators, and sending files from the inbox
- Team members, roles, or several Instagram accounts
- A notification centre or a search across the whole app
- Percentage changes against an earlier period

## 3. Site map

| Page | Address | In the menu |
|---|---|---|
| Sign in | `/login` | No |
| Home | `/dashboard` | Yes |
| Inbox | `/dashboard/inbox`, open chat: `?chat=<id>` | Yes |
| Leads | `/dashboard/leads`, open lead: `?lead=<id>` | Yes |
| Posts | `/dashboard/posts`, editor: `?post=new` or `?post=<id>` | Yes |
| Calendar | `/dashboard/calendar?month=2026-12` | Yes |
| Rules | `/dashboard/rules` | Yes |
| Activity | `/dashboard/activity` | Yes |
| Analytics | `/dashboard/analytics` | Yes |
| FAQs | `/dashboard/faqs` | Yes |
| Settings | `/dashboard/settings` | Yes |
| Privacy policy | `/privacy` | No, public |
| Data deletion | `/data-deletion` | No, public |
| Page not found | any other address | No |

**Links between pages**
- Home links to Inbox, Leads, Posts, Calendar, Activity, Analytics, and Settings.
- A chat links to its lead, and a lead links to its chat.
- A calendar day opens a new post for that day. A calendar post opens that post. Both return to the calendar.
- Alert emails link straight to a chat or to a page.

## 4. Shared parts

### 4.1 App frame
- **Brand:** the name "PingBack". There is no logo yet, so a simple one is welcome.
- **Menu:** the 10 pages above, with the current one highlighted. Today it is a fixed sidebar from 1024 px, and a **Menu / Close** button on smaller screens.
- **Sign out**
- **Pause bot:** the emergency stop, visible on every page including on a phone.

**States of the pause control**

| State | Shows | Buttons |
|---|---|---|
| Running | Only the button | **Pause bot** |
| Asking | "Pause the whole bot? It stops all comment replies and DMs. You can still reply yourself." | **Yes, pause**, **Cancel** |
| Paused | A clear banner on every page: "Bot completely paused" | **End pause** |
| Error | An error message | |
| Not connected | Nothing | |

### 4.2 Component list

| Component | Variants and notes |
|---|---|
| Button | Primary, secondary, danger. Normal and small. Busy text such as "Saving..." |
| Link styled as a button | "Open in Instagram", "Export CSV", "Open chat" |
| Text field | Label, optional hint, error text. Types: text, email, password, phone, date, date and time, number, search |
| Text area | Same, with a character or byte counter in the hint |
| Dropdown | Label and options |
| Checkbox, radio buttons | Used in rules and FAQs |
| File chooser | One file, or several for a carousel. Drag and drop would be new |
| Card | Title and content |
| Notice | Error, warning, success |
| Status label | See section 6 for every status |
| Unread badge | A number |
| Filter chips | Inbox filters |
| Period switch | 7, 30, 90 days |
| Number tile | Big number and label, sometimes a link |
| Label and value list | Lead facts, account facts |
| List row, clickable | Chats, leads, home blocks |
| Message bubble | Customer, bot, owner |
| Media thumbnail | Photo, video, "No file yet", "File deleted", and an "N items" badge |
| Daily bar chart | One bar per day, with the value on hover or tap |
| Horizontal bar list | Name, number, bar |
| Data table | Analytics by day |
| Month grid | Calendar |
| Inline confirmation | A question with two buttons, in place of the original button |
| Retry button | "Retry", "Retrying...", error text beside it |
| Show more | Adds the next items to a list |
| Back link | On a chat (phone only), lead, and post editor |

### 4.3 Behaviour to design for
- **Lists refresh by themselves** every 3 to 30 seconds, so avoid entry animations that would replay on each refresh.
- **Loading** is only the text "Loading..." today. Skeletons are welcome.
- **If a refresh fails**, the error appears above the old data, which stays visible.
- **Times** are in Indian time, for example "29 Dec 2026, 6:38 pm".
- **Money** is written "Rs 700".

## 5. Pages

### 5.1 Sign in
- **Shows:** "PingBack", "Sign in to manage your Instagram replies."
- **Fields:** Email, Password
- **Actions:** **Sign in** (busy: "Signing in..."), link to the privacy policy
- **Errors:** "Wrong email or password.", "Enter your email and password.", "Sign in is not available right now. Try again in a minute."
- There is no sign-up and no "forgot password".

### 5.2 Home
**Purpose:** show what needs the owner today.

**A. Warnings: "Needs a look"** (hidden when there are none). Each line links to the page that fixes it.
- Connect your Instagram account to start.
- Meta has blocked this app from using Instagram.
- Instagram no longer accepts the access token.
- The last check of the Instagram connection failed.
- The access token expires in 5 days. Paste a new one.
- The AI is not set up, so DMs get no automatic replies.
- AI replies to DMs are off.
- The background timer has stopped. PingBack works only while the dashboard is open.
- Posts that were not published: 1.
- Comment replies failed this week: 2.
- Failed background jobs: 1.

**B. Six number tiles**, all links: Need you, Chats, Leads, Qualified leads, Comments handled, Upcoming posts.

**C. Four blocks**

| Block | Rows | Each row shows | Empty text | Link |
|---|---|---|---|---|
| Waiting for you | up to 5 | Customer, reason, last message | No chat needs you right now. | See all 6 in the inbox, or Open the inbox |
| Coming up | up to 3 | Post type, date and time, caption | No posts planned. **Plan a post** | Open the calendar |
| Latest leads | up to 5 | Name or username, status, product or "No product yet" | No leads yet. A customer becomes one after naming a product or sharing a phone number or email. | See all leads |
| Customer messages, last 7 days | chart | One bar per day, and the total | Bars at zero | Open analytics |

### 5.3 Inbox
**Layout today:** chat list on the left, open chat on the right. On a phone, one at a time with "Back to all chats".

**A. Chat list**
- Search by name
- Filters: **All**, **Needs you**, **Bot paused**, **Bot active**
- Each chat shows:
  - `@username`, or a display name, or "Instagram user"
  - unread count (hidden at 0)
  - start of the last message, or "No messages"
  - "Needs you" when it applies
  - bot state: "Bot" when active, otherwise the reason it is quiet (section 6)
  - time of the last message
- The open chat is highlighted.
- **Empty:** "No chats yet." or "No chats match."

**B. Open chat, header**
- Customer name
- "Bot is active in this chat", or "Bot is quiet. Allergy question"
- **Open in Instagram** (when a link is known)
- **Pause in this chat** or **Resume in this chat**
- Sometimes: "This chat needs a look from you." with **Mark as done**

**C. Messages**
- Sender (Customer, Bot, or You) and time
- Text, which can have several lines
- **Open attachment** link when there is one
- "Reaction: ❤️"
- Delivery, only when there is something to say: "Sending...", "Not confirmed", "Not sent: reason"
- **Empty:** "No messages yet."

**D. Reply box**
- Text area "Your reply", with a counter: "120 of 1000 bytes. Sending pauses the bot in this chat."
- "Time left to reply: 23 h 54 min", as a warning below one hour
- **Send** (busy: "Sending..."). Disabled when empty or too long.
- **Too long:** "1040 of 1000 bytes. Shorten the message."
- **Window closed**, in place of the box: "The 24-hour window is closed, so PingBack cannot reply until the customer writes again. You can still reply in the Instagram app."
- **Customer has not written yet:** "You can reply here after the customer answers. Until then, use the Instagram app."

**E. Customer details** (when a lead record exists)
- Status, filled-in lead fields (section 5.4), and an **Edit lead** link
- **Empty:** "No details yet."

**No chat chosen (desktop):** "Choose a chat to read it."

### 5.4 Leads
**A. List**
- Search: "Name, phone, product, or area"
- Status filter: All, and the six lead statuses
- **Export CSV**, which uses the current search and filter
- Each lead shows: name (or username), `@username`, status, last contact time, then product, date needed, and phone, or "No details yet"
- 50 at a time with **Show more**, up to 200. After that: "Search or export to see older leads."
- **Empty:** "No leads yet. A customer becomes a lead when they name a product or leave a phone number or email." or "No lead matches this search."

**B. One lead**
- Back link, name, and **Open chat**
- **Facts:** Instagram username; came from (Comment or DM, with the keyword and a link to the post); first contact; last contact; time of qualifying
- **Form fields:**

| Field | Type |
|---|---|
| Status | Dropdown |
| Product | Text |
| Date needed | Date |
| Name | Text |
| Phone | Phone |
| Date in their words | Text |
| Email | Text |
| Area | Text |
| Occasion | Text |
| Quantity or size | Text |
| Budget | Text |
| Delivery or pickup | Dropdown: Not known, delivery, pickup |
| Best time to call | Text |
| Notes | Text area |

- Hint on fields the owner has edited: "Written by you. The bot will not change it."
- **Save** (only active after a change), **Cancel**, "Saved.", and an error under each wrong field
- **Delete this customer:** "Removes the lead, the chat, and the text of their comments from PingBack. Instagram keeps its own copy. This cannot be undone." **Delete customer**, then **Yes, delete everything** or **Keep**

### 5.5 Posts
**A. List**
- **New post**, and a status filter: All, and the six post statuses
- Each post shows: thumbnail with "3 items" for a carousel, type, status, date and time, caption (up to 3 lines)
- Extra lines when needed:
  - progress, such as "Instagram is preparing the post..."
  - error text
  - "First comment: added", or waiting, being added, failed, and so on

| Status | Buttons |
|---|---|
| Draft | Edit, Publish now, Delete |
| Scheduled | Edit, Publish now, Cancel post |
| Publishing | None, only progress |
| Published | Open in Instagram. Retry if the first comment failed |
| Failed | Retry, Delete |
| Cancelled | Delete |

- **Questions before acting:** "Publish this on Instagram now?" and "Delete this post from PingBack?"
- **Empty:** "No posts yet. Posts that you publish in the Instagram app are not listed." or "No posts with this status."

**B. Post editor**
1. **Type:** Photo, Reel, Story, Carousel. Each has its own file hint:
   - Photo: One JPEG or PNG up to 8 MB, between 4:5 portrait and 1.91:1 landscape.
   - Reel: One MP4 or MOV up to 50 MB, 3 seconds to 15 minutes, best at 9:16.
   - Story: One photo, or a video of 3 to 60 seconds, best at 9:16. No caption.
   - Carousel: 2 to 10 photos or videos of up to 60 seconds.
2. **Files:** **Choose file** or **Add files**. Each file has a thumbnail, name, status, and **Up**, **Down**, **Remove**, and sometimes **Upload again**. Status: "Checking...", "Uploading, 45%", "Uploaded", "Converted from PNG to JPEG and uploaded", or a problem in red.
3. **Caption ideas** (AI helper, closed at first, not for stories):
   - Closed: **Get caption ideas**
   - Open: "What is the post about?", Language (English, Hindi, Hinglish), Tone (Warm, Playful, Elegant, Festive, Short and simple), Hashtags (In the caption, In the first comment, Leave them out)
   - **Suggest captions** (busy: "Writing..."), later **Suggest others**, and **Hide**
   - Results: several cards with caption, hashtags, and **Use this**. If a caption exists, it asks "Replace the caption you already have?" with **Yes, replace** or **Keep mine**. Then: "Added below. You can edit it."
4. **Caption:** counter "85 of 2200 characters, 3 of 30 hashtags with the first comment."
5. **First comment (optional)**
6. **When:** Now, or At a set time with a date and time in IST
7. **Actions:** **Publish now** or **Schedule**, and **Save as draft**. Publishing asks: "Publish this on Instagram now? Everyone can see it." **Yes, publish** or **Not yet**. While uploading: "Wait for the upload to finish."

Caption, first comment, and caption ideas are hidden for a story. A live phone-style preview of the post is a welcome idea, because the app already has the files and caption.

A post that can no longer be edited opens as a single post card with its current state.

### 5.6 Calendar
- Month title, **Previous**, **Today**, **Next**
- Hint: "Times are in IST. Choose a day to plan a post."
- **Desktop:** month grid, Monday to Sunday. Today is highlighted. Today and later days have a "+" to add a post. Past days do not.
- **Phone:** a list of days, from today on, plus earlier days that have posts
- **Each post:** time, type, status, and on a phone the caption
- Up to 3 posts per day, then "+2 more" and "Show fewer"
- **Empty:** "No posts this month. Choose a day to plan one."

### 5.7 Rules
**Intro:** "When a comment matches a rule, PingBack replies publicly and sends one DM. The first match wins."

**A. List**
- **New rule**
- Each rule shows: name, On or Off, how it matches with its keywords, posts ("All posts" or "3 selected"), and order number
- **Turn on** or **Turn off**, **Edit**, **Delete** ("Delete this rule? Its past activity stays in the log." **Yes, delete** or **Keep it**)
- **Empty:** "No rules yet" with **Start with the price rule** and **Write my own**

**B. Rule form**

| Field | Details |
|---|---|
| Name | "Only you see this." Up to 80 characters |
| A comment matches when it | Contains the keyword anywhere; Has the keyword as a whole word; Any comment |
| Keywords | Up to 30, separated by commas today. Tags would be nicer. Hidden for "Any comment" |
| Posts | All posts and Reels, or only chosen ones |
| Post picker | A scrolling list with checkbox, thumbnail, caption, type, and date |
| Public replies | 1 to 5 texts of up to 300 characters. One is picked at random. One per line today |
| DM text | Long text with a byte counter, up to 1000 |
| Order | 1 to 999. Lower numbers are checked first |
| On or off | "Turn this rule on. It answers only comments made after that." |

Actions: **Save rule** (busy: "Saving...") and **Cancel**.

### 5.8 Activity
**Intro:** "Comments from other people, and what PingBack did."
- Filter: All comments, Matched a rule, Needs a look, Not answered
- Each comment shows:
  - `@username` and time, sometimes "found by the backup check"
  - comment text and **Open the post**
  - matched: "Rule: Price enquiries, keyword "price"". Otherwise the reason (section 6)
  - when matched: status of the **Public reply** and of the **DM**, each with error text and **Retry** if it failed
- 30 at a time with **Show more**, up to 90
- **Empty:** "No comments yet. New ones appear here within seconds." or "Nothing here."

### 5.9 Analytics
- **Period:** Last 7, 30 (default), or 90 days
- **Six totals:** Comments matched, Customer messages, Bot replies, Your replies, New leads, Qualified leads
- **Three daily charts:** customer messages, comments matched, new leads. Each has a total, and the value of one day on hover or tap. They must work with 7, 30, and 90 bars.
- **All numbers by day:** a table that opens and closes, with the day and the six numbers
- **Four bar lists:**
  - From comment to order: Commented, Got the automatic DM, Wrote back, Qualified, Won
  - Where new leads came from: A comment, A direct message
  - Top rules: rule name and number of comments
  - Why chats were handed to you: reason and count
- **Empty:** "Nothing happened in this period yet. Comments, chats, and leads will appear here." Each bar list also has its own empty text.

### 5.10 FAQs
**Intro:** "The bot answers customers from this list. A change counts from the next message."
- **Add FAQ**, and "15 of at most 40 are on"
- Each FAQ shows: question, On or Off, answer, sometimes "Always goes to you", and warnings such as "Rs 900 is not in the price list, so check that the two do not disagree."
- **Edit**, **Up**, **Down**, **Turn on** or **Turn off**, **Delete** (then **Yes, delete** or **Keep**)
- The allergy FAQ cannot be turned off or deleted: "Stays on, because allergy answers must be safe."
- **Form, opens in place:** Question (up to 200 characters), Answer (up to 600, with a counter), checkbox "After this answer, hand the chat to me", **Save**, **Cancel**
- **Empty:** "No FAQs yet."

### 5.11 Settings
1. **Instagram account**
   - Account, status, token expiry, last checked
   - **Check now** (busy: "Checking..."), with a result such as "Checked just now. Everything works."
   - Access token field with **Connect** or **Replace token**. If the token has several accounts, one button for each: "Use @name"
   - **Empty:** "No account is connected yet." Cards 2 to 4 are hidden until an account is connected.
2. **Bot**
   - AI replies to DMs: On or Off, the AI model name, an explanation, and a switch button
   - Whole bot: Running or Paused, an explanation, and **Pause everything** or **Resume**
3. **Email alerts**
   - On, Off, or Not set up
   - **Turn off alerts** or **Turn on alerts**, and **Send test email**
4. **Backup checks**
   - Check comments, and Check DMs: Off, every minute, 2, 5, or 15 minutes, or every hour
5. **Background work**
   - Last run by the timer, a warning when it is late, and the last error
   - **Failed jobs:** type, number of tries, time, error, and **Retry**. Empty: "None."

In test mode, the page also shows: "Test mode: this copy of PingBack does not contact Instagram."

### 5.12 Simple pages
- **Privacy policy** and **Data deletion:** text pages with headings, lists, and links. Public.
- **Page not found:** "This address does not exist." with **Go to Home**
- **Crashed page**, inside the app frame: "This page stopped working. Your data is safe, and the bot keeps running. Try again, or open another page." with **Try again**

## 6. Every status

| Group | Values |
|---|---|
| **Lead** | New, Engaged, Qualified (good), Handed over, Won, Lost |
| **Post** | Draft, Scheduled, Publishing (in progress), Published (good), Failed (bad), Cancelled |
| **Why the bot is paused in a chat** | You paused the bot, You replied yourself, Asked for a person, Complaint, Refund, Allergy question, The bot was unsure twice, The bot could not answer |
| **Why the bot closed a chat** | Closed: off topic, Closed: going in circles, Closed: too many replies today, Closed: abusive language |
| **Comment reply or DM** | Sent (good), Waiting, Sending, Not needed, Not confirmed (warning), Skipped (warning), Failed (bad) |
| **Comment that was not answered** | Being checked, No rule matched, Your own comment, A reply inside a thread, Made before the rule was turned on, The bot was paused |
| **First comment** | will be added after publishing, waiting, being added, added, checking whether it was added, failed, skipped |
| **Publishing progress** | Starting, Sending the files to Instagram, Instagram is preparing the files, Sending the post to Instagram, Instagram is preparing the post, Publishing, Checking whether it is live, Done |
| **Instagram connection** | Connected, Needs a new token, Blocked by Meta |
| **Rule, FAQ, AI replies, alerts** | On, Off |
| **Whole bot** | Running, Paused |

## 7. Current look

It is plain: thin borders, white cards, almost no icons, and one berry accent colour. Change it freely.

| Token | Light | Dark | Used for |
|---|---|---|---|
| Background | `#faf9f7` | `#151312` | Page |
| Surface | `#ffffff` | `#1f1c1b` | Cards, menu |
| Text | `#1c1a19` | `#f0ece8` | Main text |
| Muted text | `#66605c` | `#aaa29c` | Times, hints |
| Line | `#dedad5` | `#3a3533` | Borders |
| Accent | `#a3304f` | `#b83a5c` | Main buttons, current page |
| Chart | `#a3304f` | `#c94a6d` | Bars |
| Danger | `#b3261e` | `#ff9a90` | Errors, delete |
| Warning | `#835400` | `#f2bd62` | Warnings |
| Success | `#1d6b3a` | `#83d3a0` | Good states |

- **Font:** Geist, 14 px body text, 24 px page titles
- **Content width:** up to 1024 px
- **Screenshots:** `docs/screenshots/` has Home, Inbox, Calendar, and Analytics

## 8. Sample content

Use made-up data like this in the design.

**Chats**

| Customer | Last message | State |
|---|---|---|
| @riya.bakes.fan | Is the red velvet cake safe for a nut allergy? | Needs you, Allergy question, 2 unread |
| @amit_k | Chocolate truffle 1 kg kitne ka hai? | Bot |
| @neha.mumbai | क्या आप सोमवार को खुले हैं? | Bot |
| @kabir_s | I want a refund please | Needs you, Refund |

**A conversation**
- Customer: Chocolate truffle 1 kg kitne ka hai? Eggless chahiye.
- Bot: 1 kg eggless chocolate truffle Rs 1,500 ka hai 🍰 Kis date ke liye chahiye?
- Customer: Sunday. I am Riya, 98765 43210
- Bot: Thank you, Riya! Our team will contact you to confirm the order.
- Customer: Is it safe for a nut allergy?
- Bot: Our kitchen handles nuts, gluten, dairy, and eggs, so we cannot promise allergen-free food. Someone from our team will reply to you here about this.
- You: Hi Riya, this is Asha from Sugarloom Bakes.

**Leads**

| Name | Product | Date needed | Phone | Status |
|---|---|---|---|---|
| Riya | Chocolate truffle cake, eggless | 2027-01-03 | +919876543210 | Handed over |
| Amit | Red velvet cake | 2027-01-05 | +919876500000 | Qualified |
| @neha.mumbai | Cupcakes | | | New |

**Posts**
- Photo, Scheduled, 1 Jan 2027, 10:30 am: "New year, new cake 🎂 Order by 30 December."
- Reel, Published, 29 Dec 2026, 6:10 pm: "A morning in our kitchen"
- Carousel, Failed, 28 Dec 2026, 5:00 pm: "Three ways to celebrate"
