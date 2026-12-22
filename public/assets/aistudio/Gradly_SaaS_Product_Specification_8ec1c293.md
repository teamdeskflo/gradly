# Gradly --- SaaS Product Requirements & Software Specification

**Document type:** Product requirements, functional specification and
technical architecture\
**Product:** Gradly\
**Tagline:** Your Personal Academic Operating System\
**Category:** Academic productivity, learning management and AI-assisted
study workspace\
**Platforms:** Responsive web application for desktop, tablet and
mobile\
**Version:** 1.0

------------------------------------------------------------------------

## 1. Product overview

Gradly is a comprehensive academic productivity SaaS application that
brings the complete study workflow into one connected workspace. It
combines syllabus management, subject workspaces, chapter tracking,
notes production, document management, AI-assisted learning, planning,
revision, practice, assessments, analytics and external integrations.

Gradly is not a school administration system or a simple timetable app.
It is a student-controlled operating system for organising and executing
academic work.

### Product capabilities

-   Organise subjects, units, chapters and topics.
-   Track learning progress, unfinished work and revision needs.
-   Store and find notes, textbooks, PDFs, links and resources.
-   Transform source material into structured, editable and printable
    notes.
-   Use supported AI providers for learning and content transformation.
-   Plan study sessions and manage tasks and deadlines.
-   Practise questions, record mistakes and track assessments.
-   Understand progress using real analytics.
-   Access the same workspace across devices.

### Core principles

1.  One connected workspace: features share data and link to relevant
    subjects and chapters.
2.  User control: users decide what is complete, saved, printed, revised
    or deleted.
3.  Truthful status: never show an integration or sync as working unless
    it actually works.
4.  No fabricated analytics: metrics come from real records.
5.  Flexible structure: users can create, rename, reorder, archive and
    customise content.
6.  Source integrity: AI material retains source references and
    distinguishes source-supported information from additional
    explanation.
7.  Cross-device continuity: data persists and synchronises securely.
8.  Data portability: users can export and back up their work.
9.  Maintainability: use modular architecture and reusable components.

## 2. Brand and visual system

### Brand

-   Name: **Gradly**
-   Tagline: **Your Personal Academic Operating System**
-   Tone: focused, capable, modern, calm and encouraging.

### Core palette

  -----------------------------------------------------------------------
  Colour                  Hex                     Primary use
  ----------------------- ----------------------- -----------------------
  Cream                   `#F5F0E6`               Light theme backgrounds
                                                  and surfaces

  Electric Orange         `#FF6A00`               Primary actions, active
                                                  states and highlights

  Charcoal                `#292723`               Light-theme text and
                                                  structure
  -----------------------------------------------------------------------

Dark theme uses near-black backgrounds, cream typography and the same
electric-orange accent. Use neutral shades derived from the palette for
borders and surface hierarchy. Do not introduce competing accent
colours.

### UI direction

-   Premium, carefully art-directed SaaS interface.
-   Clear hierarchy and restrained colour.
-   Comfortable whitespace and consistent spacing.
-   Readable typography and excellent contrast.
-   Refined tables, cards, side panels, tabs, menus and dialogs.
-   Subtle transitions and purposeful micro-interactions.
-   Consistent icon family and sizing.
-   Dense information without clutter.
-   Responsive desktop sidebar and appropriate mobile navigation.
-   Light, dark and system theme options.

Avoid excessive gradients, decorative clutter, oversized headings,
unnecessary glass effects and generic dashboard templates. The supplied
logo is the authoritative brand asset; preserve its proportions and
appearance.

## 3. Platform and application structure

Responsive web application for desktop, tablet and mobile browsers.

### Primary navigation

1.  Overview
2.  Subjects
3.  Syllabus
4.  Notes Studio
5.  Notes Library
6.  Tasks
7.  Planner
8.  Timetable
9.  Calendar
10. Revision Centre
11. Study Sessions
12. Question Bank
13. Mistake Notebook
14. Tests & Exams
15. Analytics
16. AI Assistant
17. Resources & Integrations
18. Settings

Include global search, quick-create menu, notifications, workspace menu,
breadcrumbs and keyboard-accessible navigation. Navigation should
collapse on desktop and adapt for mobile.

## 4. Workspace and academic structure

Support workspaces for different academic years, grades, curricula and
examinations.

Workspace fields: - Name, academic year, grade/level and curriculum
label. - Examination name and date. - Subjects and preferences. -
Created and updated timestamps.

Use the hierarchy:

`Workspace → Subject → Section/Unit → Chapter → Topic/Subtopic`

Users can create, edit, reorder, archive and delete records. Support
manual creation and structured CSV import. Do not hard-code official
syllabus content.

## 5. Overview dashboard

Show real, actionable information.

### Summary metrics

-   Overall syllabus progress.
-   Chapter counts by status.
-   Learning milestone completion.
-   Notes and resource availability.
-   Tasks completed today.
-   Revisions due and overdue.
-   Study time today and this week.
-   Upcoming tests and deadlines.

### Dashboard modules

-   Today's Mission.
-   Continue Studying.
-   Subject Progress.
-   Revision Queue.
-   Upcoming Events.
-   Weekly Study Activity.
-   Weak Topics.
-   Recent Activity.
-   Quick Actions.

Allow modules to be reordered, hidden and restored. Use useful empty
states. Never populate a real workspace with fake analytics.

## 6. Subject workspaces

Every subject has a dedicated workspace consolidating its academic
activity.

Sections: 1. Overview. 2. Syllabus and chapters. 3. Notes. 4. Resources.
5. Practice and questions. 6. Revision. 7. Tests and marks. 8.
Analytics.

Show subject progress, chapter counts, study time, upcoming tasks, notes
availability, revision queue, assessment performance, weak topics and
recently used resources.

All sections must be connected. A note created for a chapter should
appear in that chapter's resources and the subject's notes view.

## 7. Syllabus and chapter management

### Chapter fields

-   Title and chapter number.
-   Parent subject and optional section.
-   Description.
-   Topics and subtopics.
-   Difficulty: Easy, Medium or Hard.
-   Priority: Low, Normal, High or Critical.
-   Estimated and actual duration.
-   Target completion date.
-   Status: Not Started, In Progress, Completed or Needs Review.
-   Confidence rating from 1--5.
-   Importance, tags and personal remarks.
-   Attachments and linked resources.
-   Created and updated timestamps.

### Independent learning checklist

-   Chapter started.
-   Textbook read.
-   Concepts understood.
-   Class notes reviewed.
-   Notes prepared.
-   Textbook exercises completed.
-   Additional questions practised.
-   Important questions completed.
-   Diagrams, maps or formulas practised.
-   Chapter test attempted.
-   Mistakes reviewed.
-   Revision sessions completed.

### Notes availability checklist

Track independently: - Soft-copy notes available. - Hard-copy notes
available. - Textbook PDF available. - Question bank available. -
Handwritten notes available. - Printable version available.

Resource availability is not proof of learning mastery. Show a
transparent progress breakdown. Allow manual chapter-status override and
label it clearly.

## 8. Notes Studio --- document production workspace

Notes Studio is a core module for collecting source material, generating
notes, editing documents, designing printable pages and saving outputs.

### Main entry points

-   Create Notes.
-   Existing Notes.
-   Drafts.
-   Templates.
-   Recent Production.

### Create Notes workflow

**Stage A --- Context:** workspace, subject, chapter/topic, title, notes
type, AI provider and output language.

**Stage B --- Sources:** pasted text, PDF, DOCX, TXT, Markdown,
supported images, existing Gradly resources, external source links,
NotebookLM/Gemini Notebook references and personal notes.

Show source name, type, processing state and extraction errors. Never
imply an external URL has been read unless its contents were actually
retrieved.

**Stage C --- Notes types:** 1. Complete chapter notes. 2. Detailed
explanatory notes. 3. Short revision notes. 4. Last-minute revision
sheet. 5. Definitions and terminology. 6. Formula sheet. 7. Dates and
important facts. 8. Question-and-answer notes. 9. Topic summary. 10.
Custom notes.

**Stage D --- Generation:** organise headings, subheadings, definitions,
dates, facts, formulas, examples and important questions. Preserve
source meaning, reference source material and label additional
explanations. Avoid unsupported factual additions.

**Stage E --- Editor:** headings, paragraphs, lists, tables, equations,
images, diagrams, emphasis, highlighting, page breaks, undo/redo,
autosave and search within document.

**Stage F --- Design and export:** A4 templates for classic academic
notes, minimal notes, detailed chapter notes, quick revision sheets,
formula sheets and question-answer sheets.

Controls include font, font size, margins, line spacing, headers,
footers, page numbering, subject/chapter labels and page breaks.

Generate actual downloadable PDFs with correct A4 dimensions, readable
text, proper pagination, no clipped content, Unicode support including
Assamese, mathematical notation and ink-friendly pages. Support DOCX
export where practical.

**Stage G --- Save and version:** save finished documents to Notes
Library and link them to their subject and chapter. Maintain drafts,
final states, version history, source references, provider metadata
where available and timestamps. Never overwrite a saved version without
confirmation.

## 9. Existing Notes and Notes Library

Organise documents by workspace, subject, chapter, resource type,
folders and tags.

Resource types include generated notes, personal notes, PDF, DOCX, text
document, image/diagram, textbook, question bank, formula sheet, past
paper, NotebookLM notebook, website/article, video and other.

Resource fields: - Title and description. - Subject and chapter/topic. -
Resource type. - Storage reference or URL. - Tags. - Soft-copy and
hard-copy status. - Reviewed and printed status. - Version. -
Created/updated timestamps. - Comments.

Actions: open, preview, upload, download, add link, edit metadata,
duplicate, rename, archive, delete with confirmation, print, export and
attach to another chapter.

Provide search and filters for subject, chapter, resource type and
availability.

## 10. AI provider manager and AI assistant

Use an extensible provider layer.

### Google Gemini

Use supported official Gemini APIs for concept explanations, summaries,
document analysis, notes generation, practice questions and study
planning.

### OpenAI

Use the official OpenAI API for source transformation, structured note
generation, document analysis, explanations, revision sheets, question
generation and answer review.

### Provider selection

-   Gemini.
-   OpenAI.
-   Automatic selection based on configured provider availability and
    task requirements.

Provide secure configuration, provider/model selection, connection
tests, status, errors, usage where available and disconnect controls.

Never expose secrets in frontend code, local storage, public logs or
client bundles. Use server-side secrets or secure backend configuration.
Clearly disclose API access and billing. Do not initiate paid requests
without configured credentials and user consent.

### AI Assistant capabilities

-   Explain a concept.
-   Explain selected source material.
-   Summarise a chapter.
-   Create notes and flashcards.
-   Generate quizzes and practice tests.
-   Review answers and explain mistakes.
-   Suggest revision priorities.
-   Generate study plans and chapter checklists.

Allow context selection from workspace, subject, chapter, notes and
uploaded documents. Label output as source-grounded or general
explanation. Require user confirmation before saving generated content.

## 11. NotebookLM and Google ecosystem integrations

Create an integrations centre with accurate connection states.

### NotebookLM / Gemini Notebook

Use Google's official documented Gemini Notebook API where available.

Implement only documented capabilities, potentially including notebook
creation and management, supported source addition and processing
status. Associate notebooks with subjects and chapters, store references
and provide open actions.

Do not assume all NotebookLM consumer features are exposed through the
API. Do not claim notebook chat, audio generation or artifact control
unless officially supported and implemented.

Provide a manual bridge: save notebook URL, open NotebookLM, copy
generated content into Notes Studio and track the imported content.

### Google Drive

Supported OAuth connection, save document/folder references, access
authorised files and display sync/permission status.

### Google Calendar

Optional OAuth connection, create and sync study events where
implemented, display last sync and errors.

### Google Sheets

CSV and supported spreadsheet import/export for marks, chapter trackers
and tasks.

Use official APIs, minimum OAuth scopes, real connection states and
disconnect controls. Never store Google passwords or scrape
authenticated browser sessions.

## 12. Tasks and daily planner

Task fields: title, description, subject/chapter, category, scheduled
date, start/due time, estimated/actual duration, priority, status,
recurrence, reminder and notes.

Categories: learn, read, prepare notes, practise, memorise, revise,
test, review mistakes, organise resources and other.

Actions: create, edit, duplicate, complete, skip, reschedule, delete,
bulk update, filter and search.

Keep task history. Never silently delete or move incomplete tasks.

Daily review: planned tasks, completed tasks, actual study time,
unfinished tasks, what went well, difficulties and tomorrow's
priorities.

## 13. Timetable and calendar

Support day, week and month views; custom study blocks; recurring
sessions; breaks; deadlines; tests and revision events.

Each block supports title, subject, linked task/chapter, start/end time
and recurrence. Calendar sync is only active when authentication and
actual synchronisation work.

## 14. Revision Centre

Create a configurable spaced-revision engine.

Suggested intervals: - First revision: 1 day after learning. - Second
revision: 3 days after the previous revision. - Third revision: 7 days
later. - Fourth revision: 14 days later.

Allow custom intervals.

Track revision number, chapter/topic, due/completed dates, confidence
before and after, duration, mistakes, notes and next suggested revision.

Views: due today, overdue, due this week, upcoming and completed
history.

Prioritise overdue, low-confidence and exam-relevant items. Explain
prioritisation. Rescheduling must not erase revision history.

## 15. Study sessions and focus timer

Provide start, pause, resume and finish; subject/chapter association;
session intention; custom focus duration; optional Pomodoro presets;
break duration; actual focused duration; notes and outcome.

Paused time must not count as focused time. Support manual session
logging with a clear label.

## 16. Question Bank

Question fields: question text, subject/chapter/topic, type, marks,
difficulty, source/year, answer/solution, student attempt, correctness,
tags and attachment.

Features: custom collections, random quizzes, timed practice,
incorrect-question queue, reattempt scheduling and chapter/difficulty
filters.

Respect copyright restrictions. Organise user-provided content and do
not reproduce substantial copyrighted material without permission.

## 17. Mistake Notebook

Record question/topic, subject/chapter, mistake category, what went
wrong, correct method, prevention strategy, date, reattempt date and
resolved status.

Categories: conceptual, memory, calculation, careless, time management,
presentation and other.

Connect recurring mistakes to revision and practice tasks.

## 18. Tests and examinations

Test fields: name, subject and chapters, type, date, maximum marks,
marks obtained, percentage, time allowed/taken, mistakes, weak topics,
improvement notes and paper attachment.

Support chapter tests, subject tests, mock exams, school exams and
practice papers.

Analytics: subject averages, overall average, score trends,
highest/lowest scores, chapter performance, topic mistakes and
improvement between tests.

Normalise percentages when maximum marks differ. Predicted scores must
be labelled estimates and supported by sufficient data.

## 19. Analytics and reports

Calculate from real records: - Syllabus completion. - Subject
comparison. - Chapter status. - Learning milestone completion. - Notes
availability. - Study hours by date and subject. - Planned versus actual
time. - Task completion. - Revision consistency. - Confidence
distribution. - Test performance. - Mistake patterns. - Upcoming
workload.

Provide date, subject and workspace filters. Allow CSV export and
printable reports where supported. Use meaningful empty states instead
of fabricated charts.

## 20. Notifications

In-app notifications for tasks due, overdue tasks, revisions, upcoming
tests and scheduled sessions.

Browser or email reminders require explicit permission and real
notification infrastructure. Never promise background reminders unless
implemented.

## 21. Search and quick actions

Global search across subjects, chapters, topics, notes, files,
resources, tasks, questions and mistakes.

Quick-create actions for new note, task, chapter, resource, study
session, test and question.

Search results identify record type and relevant subject/chapter
context.

## 22. Settings and account management

Include profile, workspace settings, subject configuration, checklist
templates, revision intervals, theme/accent, dashboard preferences,
timer settings, notifications, integrations, export/backup and account
data deletion.

Confirm destructive actions.

## 23. Technical architecture

Suggested stack: - React and TypeScript. - Reusable component-based
UI. - Firebase Authentication. - Cloud Firestore. - Firebase Storage
where appropriate. - Secure server-side API routes/functions. - Gemini
and OpenAI provider adapters. - Reliable document editor. - Reliable A4
PDF generation pipeline.

Reuse existing infrastructure rather than replacing a working project
unnecessarily.

Suggested data entities: - Users. - Workspaces. - Subjects. -
Sections. - Chapters. - Topics. - Resources. - Notes. - NoteVersions. -
NoteSources. - NoteGenerationJobs. - Tasks. - TimetableBlocks. -
StudySessions. - RevisionItems. - Tests. - TestResults. - Questions. -
MistakeLogs. - AIConversations. - Integrations. - ActivityEvents. -
UserSettings.

Use stable IDs, ownership references and timestamps. Enforce user-level
access through Firestore security rules. Add indexes for common queries.

Reliability requirements: - Loading, empty, success and error states. -
Form validation. - Safe autosave. - Duplicate-submission prevention. -
Clear save status. - Network failure handling. - No silent data loss. -
Backup and restore. - Responsive and accessible controls.

## 24. Development and release strategy

Build through controlled implementation stages and verify each stage.

### Stage 1 --- Brand and foundation

Gradly branding, design system, responsive shell, authentication,
workspace setup, database, subjects, chapters and dashboard.

### Stage 2 --- Academic workspace

Subject pages, syllabus manager, chapter checklists, notes availability
and resource library.

### Stage 3 --- Notes Studio

Source import, notes generation, editor, templates, A4 PDF export,
version history and Notes Library connection.

### Stage 4 --- Planning

Tasks, planner, timetable, calendar, study sessions and revision engine.

### Stage 5 --- Assessment

Question Bank, Mistake Notebook, tests, marks and analytics.

### Stage 6 --- AI and integrations

Gemini, OpenAI, NotebookLM/Gemini Notebook API where supported, Drive,
Calendar and Sheets.

### Stage 7 --- Quality and release

Security, data integrity, responsive testing, export testing,
integration testing, backup/restore, accessibility and deployment.

Do not stop after creating a visual shell. Continue through the stages.
If credentials or external setup are required, document the blocker and
do not fake success.

## 25. Acceptance criteria

Gradly is ready for practical use when: 1. Users securely access their
own workspace. 2. Subject and chapter data persist across sessions and
devices. 3. Learning checklists and notes availability are independently
tracked. 4. Every subject has a connected workspace. 5. Notes can be
created from supported source material. 6. Notes can be edited,
versioned and exported as real A4 PDFs. 7. Saved notes are discoverable
and linked to chapters. 8. AI integrations work through secure
configured providers. 9. NotebookLM claims match official API
capabilities. 10. Tasks, calendar, timetable and study sessions work.
11. Revision scheduling preserves history. 12. Questions, mistakes and
assessments are stored correctly. 13. Analytics reflect actual records.
14. Search and export work. 15. Mobile and desktop layouts are usable.
16. No visible control is decorative only. 17. Data can be backed up and
restored. 18. Existing user data is preserved during updates.

## Final product standard

Gradly must be a cohesive, dependable academic productivity
platform---not a collection of disconnected widgets.

The complete journey:

**Organise → Learn → Collect Sources → Create Notes → Edit → Export →
Practise → Revise → Assess → Analyse → Improve.**

Prioritise functional completeness, trustworthy data, excellent
usability, source integrity, security and maintainable software
architecture.
