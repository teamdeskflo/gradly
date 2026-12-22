# KMax --- Complete Study Management OS

**Product requirements and build specification**\
**Version:** 1.0\
**Platform:** Responsive web app (PC + phone)\
**Initial audience:** One Class 10 student preparing for board
examinations\
**Build environment:** Google AI Studio (Build mode)\
**Working product name:** KMax

------------------------------------------------------------------------

## 1. Product vision

KMax is a personal academic operating system: one place to plan,
organise, study, practise, revise, measure progress, manage learning
resources and improve exam performance.

It should combine the useful parts of: - A subject and syllabus
manager - A chapter-by-chapter progress tracker - A notes and document
library - A daily planner and timetable - A spaced-revision system - A
task and habit manager - A test and exam tracker - An academic analytics
dashboard - An AI study assistant - A resource and integration hub

**Core principle:** The student should always be able to answer: 1. What
should I study next? 2. What is unfinished? 3. Do I have the notes and
resources I need? 4. What needs revision today? 5. Which topics are
weak? 6. Am I improving? 7. What is the best use of my remaining study
time?

KMax must be genuinely usable, not just a beautiful mock-up. Every
visible control must work, data must persist, and all progress must be
based on real user data.

## 2. Product principles

1.  **Student-controlled:** Never mark work complete without the
    student's action.
2.  **Flexible:** Let the student create, edit, reorder, archive and
    delete their own data.
3.  **Separate resources from mastery:** Having notes is not the same as
    understanding or completing a chapter.
4.  **No fabricated data:** Empty states must remain empty until the
    student enters information.
5.  **Fast to use:** Common actions should take very few clicks.
6.  **Cross-device:** PC and phone must show the same account data.
7.  **Reliable:** Autosave where appropriate, show save status, and
    prevent accidental data loss.
8.  **Expandable:** Start with Class 10, but support future grades,
    exams and custom subjects.
9.  **Accessible:** Keyboard-friendly, readable contrast, clear labels
    and sensible touch targets.
10. **Privacy-conscious:** Keep personal academic data private and
    secure.

## 3. Users, account and workspace

### Initial setup

On first launch, guide the user through: - Sign in with Google. -
Student display name (optional). - Academic year. - Grade/class. - Board
or curriculum name (editable). - Examination name and date (optional). -
Subjects to enable. - Preferred study days and available study hours
(optional). - Theme preference.

Do not assume official syllabus content. Start with the six subject
names below and let the student add chapters manually or import them.

### Multiple workspaces

Design the data model so a user can later create separate workspaces
for: - Different academic years - Different grades - Board exams - Unit
tests and school exams - Personal learning projects

For v1, one active workspace is enough, but do not hard-code the entire
app around a single exam.

## 4. Main navigation

Use a clear sidebar on desktop and a compact mobile navigation pattern.

Main sections: 1. Home / Overview 2. My Subjects 3. Syllabus & Chapters
4. Notes & Library 5. Tasks 6. Daily Planner 7. Timetable 8. Calendar 9.
Revision Centre 10. Tests & Exams 11. Practice & Question Bank 12.
Analytics 13. AI Study Assistant 14. Resources & Integrations 15.
Settings

Include global search and a quick-add action accessible from every page.

## 5. Home dashboard

The dashboard should be configurable and show real data only.

### Summary cards

-   Overall syllabus progress
-   Chapters completed
-   Chapters in progress
-   Chapters not started
-   Today's tasks completed / total
-   Revisions due today
-   Overdue revisions
-   Study time today and this week
-   Upcoming tests

### Dashboard sections

-   **Today's Mission:** ordered tasks for today, with completion
    controls.
-   **Continue Studying:** recently opened chapters and resources.
-   **Revision Queue:** due and overdue revision items.
-   **Upcoming:** tests, deadlines and scheduled sessions.
-   **Subject Progress:** progress for all enabled subjects.
-   **Weak Areas:** low-confidence topics and recent mistakes.
-   **Recent Activity:** completed tasks, added notes, test results and
    revisions.
-   **Quick Actions:** add task, add chapter, log study session, add
    test, add resource.

Allow dashboard cards to be rearranged, hidden or restored.

## 6. Subjects and syllabus management

### Initial subjects

Create these editable starter subjects: - English - Social Studies -
General Science - Mathematics - Assamese - Computer

The student can rename, reorder, colour-code, archive, enable or remove
subjects. Social Studies and General Science should support sub-subjects
or categories, for example: - Social Studies: History, Geography,
Economics, Political Science - General Science: Physics, Chemistry,
Biology

These categories are optional and editable.

### Syllabus structure

Support: `Workspace → Subject → Unit/Section → Chapter → Topic/Subtopic`

Every level should be addable, editable, reorderable and removable.
Support bulk chapter creation and CSV import/export.

### Chapter record

Each chapter should support: - Chapter title and number - Subject and
optional section - Description - Topic/subtopic checklist - Difficulty:
Easy / Medium / Hard - Priority: Low / Normal / High / Critical -
Estimated time - Actual study time - Target completion date - Status:
Not started / In progress / Completed / Needs review - Confidence rating
(1--5) - Importance rating - Personal notes - Tags - Attachments and
resource links - Created and updated dates

### Independent chapter checklists

Do not merge these into one completion status: - Chapter started -
Textbook read - Concepts understood - Class notes reviewed - Notes
prepared - Soft-copy notes available - Hard-copy notes available -
Textbook exercises completed - Additional questions practised -
Important questions completed - Diagrams/maps/formulas practised (where
relevant) - Chapter test attempted - Mistakes reviewed - Revision 1
completed - Revision 2 completed - Revision 3 completed

All checklist labels should be editable or configurable by subject.

### Chapter completion

Calculate progress transparently from configurable learning milestones.
Show the formula or breakdown. Resource availability must not count as
learning mastery. Let the student manually override status, with a clear
indication that it was manually set.

## 7. Notes and resource library

Create a central searchable library with folders, tags and filters.

### Resource types

-   Typed notes
-   PDF notes
-   Word/document files
-   Presentations
-   Images and diagrams
-   Handwritten notes reference
-   Textbook
-   Question bank
-   Past paper
-   Formula sheet
-   Map/diagram sheet
-   NotebookLM notebook
-   Website/article
-   Video/lesson
-   Audio
-   Other

### Resource fields

-   Title
-   Subject
-   Chapter/topic
-   Resource type
-   File or URL
-   Description
-   Tags
-   Soft-copy available (yes/no)
-   Hard-copy available (yes/no)
-   Reviewed (yes/no)
-   Date added
-   Last reviewed
-   Personal rating
-   Notes/comments

### Required features

-   Upload and download supported files.
-   Preview supported PDFs and images.
-   Open external links safely in a new tab.
-   Search by title, subject, chapter and tag.
-   Filter by missing notes, soft copy, hard copy, resource type and
    review status.
-   Link one resource to multiple chapters where appropriate.
-   Show a chapter's resources inside its chapter page.
-   Detect duplicate links/files where practical.
-   Never claim a file is uploaded if only a URL has been saved.

### Notes status

Show separate statuses: - No notes - Soft copy only - Hard copy only -
Both available - Needs updating - Reviewed

## 8. Tasks and daily planner

### Task fields

-   Task title
-   Description
-   Subject
-   Chapter/topic
-   Task type
-   Date
-   Start time (optional)
-   Due time (optional)
-   Estimated duration
-   Actual duration
-   Priority
-   Status: To do / In progress / Done / Skipped
-   Recurrence (optional)
-   Notes
-   Reminder preference

Task types: - Learn a topic - Read textbook - Prepare notes - Practise
questions - Memorise - Revise - Take a test - Review mistakes - Organise
resources - Other

### Task functionality

-   Create, edit, duplicate, complete, skip, reschedule and delete
    tasks.
-   Drag and drop where practical.
-   Filter by subject, date, priority and status.
-   Bulk reschedule or complete.
-   Show overdue tasks clearly without shaming language.
-   Keep a completion history.
-   Ask for confirmation before destructive bulk actions.

### Daily plan

-   Daily target and available study time
-   Planned sessions
-   Task list
-   Completed work
-   Actual study time
-   Breaks
-   Daily reflection:
    -   What did I finish?
    -   What remains?
    -   What was difficult?
    -   What should I do differently tomorrow?

Allow the student to copy an unfinished task into a future date instead
of silently moving or deleting it.

## 9. Timetable and calendar

Provide: - Day view - Week view - Month view - Editable study blocks -
Subject colour labels - Break blocks - Exam/test events - Revision
events - Task deadlines

A timetable block should include title, subject, start/end time, repeat
rule and optional linked task/chapter.

Support recurring sessions, exceptions and time-zone-safe date handling.
The student must be able to edit or remove any block.

Calendar sync is optional and must only be shown as connected when real
authentication and sync are implemented.

## 10. Revision Centre

Build a real revision engine, not just a list of checkboxes.

### Default configurable schedule

After a learning session or completion event, suggest: - Revision 1: 1
day later - Revision 2: 3 days after Revision 1 - Revision 3: 7 days
after Revision 2 - Revision 4: 14 days after Revision 3 - Further
revision: configurable

These are suggested defaults, not mandatory rules.

### Revision item fields

-   Chapter/topic
-   Revision number
-   Due date
-   Completed date
-   Status
-   Confidence before revision
-   Confidence after revision
-   Time spent
-   Notes / mistakes
-   Next suggested date

### Revision dashboard

-   Due today
-   Overdue
-   Due this week
-   Upcoming
-   Completed history
-   Low-confidence items

Prioritisation should consider overdue duration, confidence, exam
proximity, chapter importance and recent test performance. Explain why
an item is prioritised.

Allow snoozing and rescheduling. Never erase a missed revision.

## 11. Study sessions and focus

Create a study session timer with: - Start, pause, resume and finish -
Subject and chapter selection - Session intention - Optional Pomodoro
presets - Custom focus and break durations - Actual duration - Session
notes - Distraction count (optional) - Session outcome

Do not count paused time as focused time. Allow manual session entry
with a clear "manually logged" label. Show daily and weekly study-time
summaries.

## 12. Tests, exams and marks

### Test record

-   Test name
-   Subject(s)
-   Chapters/topics covered
-   Test type
-   Date
-   Maximum marks
-   Marks obtained
-   Percentage (calculated)
-   Time allowed (optional)
-   Time taken (optional)
-   Result/grade (optional)
-   Mistakes
-   Weak topics
-   What to improve
-   Paper/file attachment

Support subject tests, chapter tests, mock exams, school exams and board
practice papers.

### Analytics

-   Average score by subject
-   Overall average
-   Score trend over time
-   Highest and lowest results
-   Chapter-wise performance
-   Topic-wise mistakes
-   Improvement since previous test
-   Marks distribution

Do not compare tests with different maximum marks without normalising
percentages. Do not invent a predicted board score unless there is
sufficient data and the estimate is clearly labelled as an estimate.

## 13. Practice and question bank

Allow the student to save and organise questions.

Question fields: - Question text - Subject/chapter/topic - Question
type - Marks - Difficulty - Source / year / paper - Answer or solution -
Student's attempt - Correctness - Mistake category - Tags - Attachment

Support: - Practice lists - Random quiz from selected chapters - Timed
practice - Mark for later - Incorrect questions list - Reattempt queue -
Personal question collections

Do not reproduce copyrighted textbook or exam content beyond what the
user supplies or what is permitted. User-provided material can be
organised and analysed.

## 14. Mistake notebook

A dedicated mistake log should capture: - Question or topic - Subject
and chapter - Mistake type: Concept / Memory / Calculation / Careless /
Time management / Presentation / Other - What I did wrong - Correct
method or explanation - How to avoid it next time - Date - Reattempt
date - Resolved status

Show repeated mistake patterns and link mistakes to revision tasks.

## 15. AI Study Assistant

Integrate Gemini through secure server-side calls. Never expose API keys
in browser code.

### Modes

-   Explain a concept
-   Explain simply
-   Textbook-based summary
-   Make revision notes
-   Generate flashcards
-   Create quiz
-   Create mock test
-   Check a student's answer
-   Explain a mistake
-   Make a study plan
-   Find weak areas from entered results
-   Turn a chapter into a checklist
-   Create a revision session

### Context

Let the student choose: - Subject - Chapter - Uploaded source files -
Saved notes - Question bank - Exam or test context

Clearly label answers as: - Based on selected source - General
explanation - AI-generated practice material

Never claim that an answer is from the textbook unless the relevant
source was actually provided and used. Encourage verification of
important facts, dates and formulas.

### AI safeguards

-   Show loading and error states.
-   Allow retry and stop.
-   Do not silently overwrite notes or student data.
-   Ask before saving AI-generated content to the library.
-   Keep a chat history with delete controls.
-   Provide a way to report incorrect output.

## 16. NotebookLM and Google ecosystem

### NotebookLM link manager

For each subject and chapter, allow: - Notebook name - Notebook URL -
Associated subject/chapter - Source list or source links - Notes
generated? checkbox - Notes reviewed? checkbox - Last accessed date -
Comments

Provide an "Open NotebookLM" action.

A saved URL is a shortcut, not a full integration. Do not claim to read
or control NotebookLM unless a supported official API or authorised
integration is implemented.

### Integration architecture

Prepare optional integration modules for: - Google Drive - Google
Calendar - Google Sheets - Gemini - Official Google Notebook API where
supported

Use OAuth with minimum necessary scopes. Show connection state,
permissions, last sync, errors and disconnect action. Do not store
Google passwords or scrape authenticated browser sessions.

### Import/export

-   CSV import/export for subjects, chapters, tasks and marks.
-   JSON full backup and restore.
-   Downloadable reports.
-   Clear import preview and validation.
-   Never overwrite existing data without confirmation.

## 17. Analytics and reports

Build a dedicated analytics area with: - Syllabus completion by
subject - Chapter status distribution - Learning milestone completion -
Notes/resource availability - Study time by day/week/subject - Planned
versus actual time - Task completion rate - Revision consistency -
Overdue revision count - Confidence distribution - Test score trends -
Weak subjects and topics - Mistake categories - Upcoming workload

Filters: - Date range - Subject - Exam/workspace - Test type

Allow export to CSV and a clean printable report/PDF if supported.

Every chart must use real data and include a useful empty state.

## 18. Notifications and reminders

In-app reminders for: - Today's tasks - Overdue tasks - Revision due -
Upcoming tests - Timetable sessions

Browser notifications and email/calendar reminders are optional
enhancements and must request permission. Do not promise reminders when
the app is closed unless a real notification service is configured.

## 19. Settings and customisation

Include: - Profile - Workspace and exam settings - Subject settings -
Chapter checklist templates - Revision interval settings - Study timer
settings - Theme and accent settings - Dashboard customisation -
Notification preferences - Connected apps - Data export/import - Account
data deletion - Privacy and security information

## 20. Data model

Use a well-structured Firestore schema with user/workspace isolation.
Suggested collections:

-   users
-   workspaces
-   subjects
-   sections
-   chapters
-   topics
-   resources
-   tasks
-   timetableBlocks
-   studySessions
-   revisionItems
-   tests
-   testResults
-   questions
-   mistakeLogs
-   aiConversations
-   integrations
-   activityEvents
-   userSettings

Every record should include the appropriate owner/workspace references
and createdAt/updatedAt timestamps.

Use stable document IDs and relationships rather than relying on display
names. Add indexes for common filters. Enforce Firestore security rules
so users can only read and modify their own records.

## 21. Functional quality requirements

-   Every button, menu, checkbox, filter and form must work.
-   All CRUD operations must be connected to persistent storage.
-   Show loading, empty, success and error states.
-   Validate forms and display understandable errors.
-   Autosave safely where appropriate.
-   Show saving/saved/error status.
-   Prevent duplicate submissions.
-   Confirm destructive actions.
-   Support keyboard navigation.
-   Use responsive layouts and accessible contrast.
-   Handle offline or network failure gracefully where practical.
-   Do not use fake seed analytics.
-   Do not create fake integration connection states.
-   Do not silently discard unsaved changes.
-   Do not break existing data during updates.
-   Add useful sample data only if the user explicitly chooses a demo
    workspace.

## 22. Build and testing strategy

Build incrementally and verify each stage before proceeding.

### Stage 1 --- Foundation

-   App shell and responsive navigation
-   Firebase project setup
-   Authentication
-   Firestore connection and security rules
-   Workspace setup
-   Subject and chapter CRUD
-   Dashboard using real data

### Stage 2 --- Academic management

-   Chapter milestones and independent notes checkboxes
-   Notes library and file/link resources
-   Search and filters
-   CSV import/export

### Stage 3 --- Planning

-   Tasks
-   Daily planner
-   Timetable and calendar
-   Study timer
-   Revision engine

### Stage 4 --- Assessment

-   Tests and marks
-   Question bank
-   Mistake notebook
-   Analytics

### Stage 5 --- AI and integrations

-   Gemini server-side integration
-   Source-aware study assistant
-   NotebookLM link manager
-   Drive/Calendar/Sheets integration where authorised and supported

### Stage 6 --- Quality and release

-   Mobile and desktop testing
-   Security rules review
-   Data backup/restore testing
-   Error handling
-   Accessibility checks
-   Deployment

After each stage, test the actual application. Fix errors before adding
more features.

## 23. Definition of done

KMax v1 is ready for daily use only when: - The student can sign in and
return to the same data. - The six subjects can be managed. - Chapters
can be added and tracked independently. - Soft-copy and hard-copy notes
availability can be ticked separately. - Notes and resources can be
saved and found. - Tasks and daily plans work. - Revision dates are
created and updated correctly. - Study sessions are recorded
accurately. - Tests and marks are stored and analysed correctly. -
Analytics reflect real records. - AI calls work securely or are clearly
marked as not configured. - NotebookLM links open correctly and are
associated with chapters. - PC and phone layouts are usable. - Data can
be exported and restored. - No visible control is merely decorative.

**Final product standard:** KMax should feel like a dependable personal
study operating system. It should be comprehensive, but easy enough to
update every day. Build real functionality first, then polish the
interface.
