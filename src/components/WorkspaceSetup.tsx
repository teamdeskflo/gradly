import { useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import {
  STARTER_SUBJECTS,
  type StarterSubjectPreset,
  type ThemePreference,
  WEEKDAYS,
} from '../types/kmax';
import type { WorkspaceSetupInput } from '../lib/firestoreService';
import { GradlyLogo } from './GradlyLogo';

interface WorkspaceSetupProps {
  defaultStudentName: string;
  currentTheme: ThemePreference;
  onThemePreview: (theme: ThemePreference) => void;
  onComplete: (input: WorkspaceSetupInput) => Promise<void>;
  onSignOut: () => Promise<void>;
  onCancel?: () => void;
}

export function WorkspaceSetup({
  defaultStudentName,
  currentTheme,
  onThemePreview,
  onComplete,
  onSignOut,
  onCancel,
}: WorkspaceSetupProps) {
  const [studentName, setStudentName] = useState(defaultStudentName);
  const [academicYear, setAcademicYear] = useState('2026–2027');
  const [grade, setGrade] = useState('Class 10');
  const [board, setBoard] = useState('');
  const [examName, setExamName] = useState('Board Examination');
  const [examDate, setExamDate] = useState('');
  const [studyDays, setStudyDays] = useState<string[]>(['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  const [dailyStudyHours, setDailyStudyHours] = useState('4');
  const [theme, setTheme] = useState<ThemePreference>(currentTheme);
  const [enabledIndices, setEnabledIndices] = useState<number[]>(
    STARTER_SUBJECTS.map((_, i) => i)
  );
  const [subjectNames, setSubjectNames] = useState<string[]>(
    STARTER_SUBJECTS.map((s) => s.name)
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleDay = (key: string) => {
    setStudyDays((prev) =>
      prev.includes(key) ? prev.filter((d) => d !== key) : [...prev, key]
    );
  };

  const toggleSubject = (idx: number) => {
    setEnabledIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleThemeSelect = (next: ThemePreference) => {
    setTheme(next);
    onThemePreview(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!studentName.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!academicYear.trim()) {
      setError('Please enter an academic year.');
      return;
    }
    if (!grade.trim()) {
      setError('Please enter your grade or class.');
      return;
    }

    const chosenSubjects: StarterSubjectPreset[] = enabledIndices
      .map((idx) => ({
        ...STARTER_SUBJECTS[idx],
        name: subjectNames[idx].trim() || STARTER_SUBJECTS[idx].name,
      }))
      .filter((s) => s.name.length > 0);

    if (chosenSubjects.length === 0) {
      setError('Select at least one subject to start your workspace.');
      return;
    }

    const hours = Number(dailyStudyHours);
    if (Number.isNaN(hours) || hours < 0 || hours > 24) {
      setError('Daily study hours must be between 0 and 24.');
      return;
    }

    setSubmitting(true);
    try {
      await onComplete({
        name: `${grade.trim()} — ${academicYear.trim()}`,
        studentName: studentName.trim(),
        academicYear: academicYear.trim(),
        grade: grade.trim(),
        board: board.trim(),
        examName: examName.trim(),
        examDate,
        studyDays,
        dailyStudyHours: hours,
        theme,
        starterSubjects: chosenSubjects,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  return (
    <div className="min-h-screen bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6]">
      <header className="flex items-center justify-between px-6 sm:px-10 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E]">
        <GradlyLogo heightClass="h-8" />
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#191815] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        )}
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10">
        <div className="mb-8">
          <p className="text-[13px] font-medium text-[#FF6A00] mb-1.5">
            Your Personal Academic Operating System.
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6] mb-2">
            Set up your Gradly workspace
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
            Configure your details and choose which starter subjects to enable. You can edit everything later, and chapters start empty until you add them.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div
              role="alert"
              className="px-4 py-3 text-[15px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl"
            >
              {error}
            </div>
          )}

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Student & Examination Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="setup-student-name"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Your name
                </label>
                <input
                  id="setup-student-name"
                  type="text"
                  required
                  maxLength={100}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Your full name"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="setup-academic-year"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Academic year
                </label>
                <input
                  id="setup-academic-year"
                  type="text"
                  required
                  maxLength={40}
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="e.g. 2026–2027"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="setup-grade"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Grade / Class
                </label>
                <input
                  id="setup-grade"
                  type="text"
                  required
                  maxLength={60}
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  placeholder="e.g. Class 10"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="setup-board"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Board / Curriculum (optional)
                </label>
                <input
                  id="setup-board"
                  type="text"
                  maxLength={100}
                  value={board}
                  onChange={(e) => setBoard(e.target.value)}
                  placeholder="e.g. SEBA / CBSE / ICSE"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="setup-exam-name"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Target examination (optional)
                </label>
                <input
                  id="setup-exam-name"
                  type="text"
                  maxLength={100}
                  value={examName}
                  onChange={(e) => setExamName(e.target.value)}
                  placeholder="e.g. HSLC Board Exam"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="setup-exam-date"
                  className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                >
                  Exam date (optional)
                </label>
                <input
                  id="setup-exam-date"
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                Starter Subjects
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-1">
                Toggle or rename your initial six subjects. Sub-subject categories are pre-suggested for Social Studies and General Science and remain fully editable.
              </p>
            </div>

            <div className="divide-y divide-[#DDD4C3]/80 dark:divide-[#2F2C27] border-t border-b border-[#DDD4C3]/80 dark:border-[#2F2C27]">
              {STARTER_SUBJECTS.map((preset, idx) => {
                const checked = enabledIndices.includes(idx);
                return (
                  <div key={preset.shortCode} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={`Enable ${subjectNames[idx]}`}
                        onClick={() => toggleSubject(idx)}
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                            : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: preset.color }}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={subjectNames[idx]}
                        onChange={(e) => {
                          const next = [...subjectNames];
                          next[idx] = e.target.value;
                          setSubjectNames(next);
                        }}
                        aria-label={`Subject name ${preset.name}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-[15px] font-medium bg-transparent border border-transparent hover:border-[#DDD4C3] dark:hover:border-[#2F2C27] focus:bg-[#F5F0E6] dark:focus:bg-[#10100E] focus:border-[#FF6A00] rounded-lg focus:outline-none"
                      />
                    </div>
                    {preset.categories.length > 0 && (
                      <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] pl-8 sm:pl-0 truncate max-w-xs">
                        {preset.categories.join(' · ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Preferences (optional)
            </h2>

            <div className="space-y-4">
              <div>
                <span className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-2">
                  Preferred study days
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = studyDays.includes(day.key);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => toggleDay(day.key)}
                        className={`px-3.5 py-1.5 text-[13px] font-medium rounded-xl border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                            : 'bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#292723] dark:hover:border-[#F5F0E6]'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="setup-daily-hours"
                    className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5"
                  >
                    Available daily study hours
                  </label>
                  <input
                    id="setup-daily-hours"
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={dailyStudyHours}
                    onChange={(e) => setDailyStudyHours(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>

                <div>
                  <span className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1.5">
                    Theme preference
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
                    {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleThemeSelect(opt)}
                        className={`py-2 text-[13px] font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                          theme === opt
                            ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                            : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-7 py-3 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {submitting ? 'Creating workspace…' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
