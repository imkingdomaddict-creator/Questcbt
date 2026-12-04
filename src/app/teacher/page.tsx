'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import type { ClassRecord, Subject, Test, Result } from '@/lib/supabase';
import * as XLSX from 'xlsx';

// ── Types ──────────────────────────────────────────────────────────────────
interface Teacher {
  id: string;
  name: string;
  username: string;
  class_ids: string[];
  subject_ids: string[];
}

interface EditableQuestion {
  id?: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  image_url?: string | null;
  image_preview?: string | null;
  image_file?: File | null;
}

interface QuestionCount {
  class_id: string;
  subject_id: string;
  class_name: string;
  subject_name: string;
  count: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function typeColor(t: string) {
  const l = t.toLowerCase();
  if (l.includes('exam')) return 'bg-orange-100 text-orange-700 border border-orange-200';
  if (l.includes('ca')) return 'bg-blue-100 text-blue-700 border border-blue-200';
  return 'bg-gray-100 text-gray-600 border border-gray-200';
}

async function compressImage(file: File, maxW = 800, quality = 0.75): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxW / img.width);
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/webp', quality);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function emptyQuestion(): EditableQuestion {
  return {
    question_text: '', option_a: '', option_b: '', option_c: '', option_d: '',
    correct_option: 'A', image_url: null, image_preview: null, image_file: null,
  };
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function TeacherPage() {
  const router = useRouter();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [tab, setTab] = useState(0);

  useEffect(() => {
    fetch('/api/teacher-auth')
      .then(r => {
        if (!r.ok) { router.push('/teacher/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (d?.teacher) { setTeacher(d.teacher); }
        setAuthLoading(false);
      })
      .catch(() => { router.push('/teacher/login'); });
  }, [router]);

  async function logout() {
    await fetch('/api/teacher-logout', { method: 'POST' });
    router.push('/teacher/login');
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-quest-light flex items-center justify-center">
        <div className="text-quest-navy text-lg font-medium">Loading...</div>
      </div>
    );
  }

  if (!teacher) return null;

  const tabs = ['Questions', 'Tests', 'Results'];

  return (
    <div className="min-h-screen bg-quest-light">
      {/* Header */}
      <div className="bg-quest-navy text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-quest-accent rounded-lg flex items-center justify-center">
            <span className="text-quest-navy font-extrabold text-lg">T</span>
          </div>
          <div>
            <p className="font-bold text-sm leading-tight">{process.env.NEXT_PUBLIC_PLATFORM_NAME ?? 'Quest College CBT'}</p>
            <p className="text-blue-200 text-xs">Teacher: {teacher.name}</p>
          </div>
        </div>
        <button onClick={logout} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors">
          Logout
        </button>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-blue-100 px-4 flex overflow-x-auto gap-1">
        {tabs.map((t, i) => (
          <button key={i} onClick={() => setTab(i)}
            className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === i ? 'border-quest-blue text-quest-blue' : 'border-transparent text-gray-500 hover:text-quest-navy'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6">
        {tab === 0 && <TeacherQuestionsTab teacher={teacher} />}
        {tab === 1 && <TeacherTestsTab teacher={teacher} />}
        {tab === 2 && <TeacherResultsTab teacher={teacher} />}
      </div>
    </div>
  );
}

// ── Shared UI ──────────────────────────────────────────────────────────────
function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-lg font-semibold text-quest-navy mb-4">{children}</h2>;
}

function Alert({ type, msg }: { type: 'success' | 'error'; msg: string }) {
  if (!msg) return null;
  return (
    <div className={`mb-4 p-3 rounded-lg text-sm ${type === 'success' ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
      {msg}
    </div>
  );
}

// ── Question Editor Row (identical to admin) ───────────────────────────────
function QuestionEditor({
  q, index, onChange, onDelete, onImagePick,
}: {
  q: EditableQuestion;
  index: number;
  onChange: (updated: EditableQuestion) => void;
  onDelete: () => void;
  onImagePick: (file: File) => void;
}) {
  const imgRef = useRef<HTMLInputElement>(null);

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    onImagePick(file);
    if (imgRef.current) imgRef.current.value = '';
  }

  function removeImage() {
    onChange({ ...q, image_url: null, image_preview: null, image_file: null });
  }

  const previewSrc = q.image_preview || q.image_url;

  return (
    <div className="border border-blue-100 rounded-xl p-4 bg-white space-y-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold text-gray-400 mt-1">Q{index + 1}</span>
        <button onClick={onDelete} className="text-red-400 hover:text-red-600 text-xs font-bold shrink-0">✕ Remove</button>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Question Text</label>
        <textarea
          className="input text-sm w-full resize-y"
          rows={3}
          placeholder="Type your question here..."
          value={q.question_text}
          onChange={e => onChange({ ...q, question_text: e.target.value })}
        />
      </div>

      <div>
        {previewSrc ? (
          <div className="relative inline-block">
            <img src={previewSrc} alt="question diagram" className="max-h-40 rounded border border-blue-100" />
            <button onClick={removeImage} className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center hover:bg-red-700">✕</button>
          </div>
        ) : (
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-blue-600 hover:text-blue-800 border border-blue-200 rounded-lg px-3 py-1.5 bg-blue-50 hover:bg-blue-100 transition-colors">
            📷 Add Image / Diagram (optional)
            <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
          </label>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-2">
        {(['a', 'b', 'c', 'd'] as const).map(opt => (
          <div key={opt} className="flex items-center gap-2">
            <span className={`text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${q.correct_option === opt.toUpperCase() ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
              {opt.toUpperCase()}
            </span>
            <input
              className="input text-sm flex-1 py-1.5"
              placeholder={`Option ${opt.toUpperCase()}`}
              value={(q as any)[`option_${opt}`]}
              onChange={e => onChange({ ...q, [`option_${opt}`]: e.target.value })}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs font-medium text-gray-600">Correct Answer:</span>
        {['A', 'B', 'C', 'D'].map(opt => (
          <button
            key={opt}
            onClick={() => onChange({ ...q, correct_option: opt })}
            className={`w-8 h-8 rounded-full text-xs font-bold transition-all ${q.correct_option === opt ? 'bg-green-500 text-white shadow' : 'bg-gray-100 text-gray-500 hover:bg-green-100'}`}
          >
            {opt}
          </button>
        ))}
        <span className="text-xs text-green-600 font-medium ml-1">✓ {q.correct_option}</span>
      </div>
    </div>
  );
}

// ── Teacher Questions Tab ──────────────────────────────────────────────────
function TeacherQuestionsTab({ teacher }: { teacher: Teacher }) {
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [counts, setCounts] = useState<QuestionCount[]>([]);
  const [filterClass, setFilterClass] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [questions, setQuestions] = useState<EditableQuestion[]>([]);
  const [uploading, setUploading] = useState(false);
  const excelRef = useRef<HTMLInputElement>(null);

  const [previewBank, setPreviewBank] = useState<{ classId: string; subjectId: string; className: string; subjectName: string } | null>(null);
  const [previewQuestions, setPreviewQuestions] = useState<any[]>([]);
  const [previewCurrent, setPreviewCurrent] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  async function openPreview(classId: string, subjectId: string, className: string, subjectName: string) {
    setPreviewLoading(true);
    setPreviewBank({ classId, subjectId, className, subjectName });
    setPreviewCurrent(0);
    const { data } = await supabase.from('questions').select('*').eq('class_id', classId).eq('subject_id', subjectId).order('created_at');
    setPreviewQuestions(data ?? []);
    setPreviewLoading(false);
  }

  async function load() {
    // Only load classes/subjects assigned to this teacher
    const { data: cd } = await supabase.from('classes').select('*').in('id', teacher.class_ids).order('name');
    const { data: sd } = await supabase.from('subjects').select('*').in('id', teacher.subject_ids).order('name');
    if (cd) setClasses(cd as ClassRecord[]);
    if (sd) setSubjects(sd as Subject[]);

    if (!cd || !sd || cd.length === 0 || sd.length === 0) return;
    const { data: qData } = await supabase
      .from('questions').select('class_id, subject_id')
      .in('class_id', teacher.class_ids)
      .in('subject_id', teacher.subject_ids);
    if (!qData) return;

    const countMap: Record<string, number> = {};
    qData.forEach((q: any) => { const key = `${q.class_id}__${q.subject_id}`; countMap[key] = (countMap[key] || 0) + 1; });
    const result: QuestionCount[] = Object.keys(countMap).map(key => {
      const [cid, sid] = key.split('__');
      const cls = (cd as ClassRecord[]).find(c => c.id === cid);
      const sub = (sd as Subject[]).find(s => s.id === sid);
      return { class_id: cid, subject_id: sid, class_name: cls?.name ?? cid, subject_name: sub?.name ?? sid, count: countMap[key] };
    });
    result.sort((a, b) => a.class_name.localeCompare(b.class_name));
    setCounts(result);
  }

  useEffect(() => {
    if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) return;
    load();
  }, [teacher]);

  async function handleExcelUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!filterClass || !filterSubject) { setErr('Select a class and subject before uploading.'); return; }
    setUploading(true); setErr(''); setMsg('');
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows: any[] = XLSX.utils.sheet_to_json(ws);
        const parsed: EditableQuestion[] = [];
        for (const row of rows) {
          const qt = String(row['question_text'] || '').trim();
          const oa = String(row['option_a'] || '').trim();
          const ob = String(row['option_b'] || '').trim();
          const oc = String(row['option_c'] || '').trim();
          const od = String(row['option_d'] || '').trim();
          const co = String(row['correct_option'] || '').trim().toUpperCase();
          if (qt && oa && ob && ['A','B','C','D'].includes(co)) {
            parsed.push({ question_text: qt, option_a: oa, option_b: ob, option_c: oc, option_d: od, correct_option: co, image_url: null, image_preview: null, image_file: null });
          }
        }
        if (parsed.length === 0) {
          setErr('No valid rows found. Ensure columns: question_text, option_a, option_b, option_c, option_d, correct_option');
        } else {
          setQuestions(prev => [...prev, ...parsed]);
          setMsg(`Loaded ${parsed.length} questions from Excel. Review below, then click Save All.`);
        }
      } catch (ex: any) {
        setErr('Failed to read Excel: ' + (ex.message || 'Unknown error'));
      }
      setUploading(false);
    };
    reader.readAsBinaryString(file);
    if (excelRef.current) excelRef.current.value = '';
  }

  function addBlankQuestion() {
    if (!filterClass || !filterSubject) { setErr('Select a class and subject first.'); return; }
    setQuestions(prev => [...prev, emptyQuestion()]);
  }

  function updateQuestion(i: number, updated: EditableQuestion) {
    setQuestions(prev => prev.map((q, idx) => idx === i ? updated : q));
  }

  function deleteQuestion(i: number) {
    setQuestions(prev => prev.filter((_, idx) => idx !== i));
  }

  async function handleImagePick(i: number, file: File) {
    const preview = URL.createObjectURL(file);
    setQuestions(prev => prev.map((q, idx) => idx === i ? { ...q, image_file: file, image_preview: preview } : q));
  }

  async function uploadImageForQuestion(file: File, classId: string, subjectId: string): Promise<string | null> {
    try {
      const compressed = await compressImage(file);
      const filename = `${classId}_${subjectId}_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`;
      const { data: uploadData, error: upErr } = await supabase.storage
        .from('question-images')
        .upload(filename, compressed, { contentType: 'image/webp', upsert: false });
      if (upErr || !uploadData) return null;
      const { data: urlData } = supabase.storage.from('question-images').getPublicUrl(filename);
      return urlData.publicUrl;
    } catch { return null; }
  }

  async function saveAll() {
    if (!filterClass || !filterSubject) { setErr('Select a class and subject first.'); return; }
    if (questions.length === 0) { setErr('No questions to save.'); return; }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question_text.trim()) { setErr(`Question ${i + 1} has no text.`); return; }
      if (!q.option_a.trim() || !q.option_b.trim()) { setErr(`Question ${i + 1} must have at least options A and B.`); return; }
      if (!['A','B','C','D'].includes(q.correct_option)) { setErr(`Question ${i + 1} has invalid correct option.`); return; }
    }

    setSaving(true); setErr(''); setMsg('');

    const withUrls: EditableQuestion[] = [];
    for (const q of questions) {
      if (q.image_file) {
        const url = await uploadImageForQuestion(q.image_file, filterClass, filterSubject);
        withUrls.push({ ...q, image_url: url, image_preview: null, image_file: null });
      } else {
        withUrls.push({ ...q, image_preview: null, image_file: null });
      }
    }

    const payload = withUrls.map(q => ({
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c || '',
      option_d: q.option_d || '',
      correct_option: q.correct_option,
      image_url: q.image_url || null,
    }));

    const res = await fetch('/api/admin-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ class_id: filterClass, subject_id: filterSubject, questions: payload }),
    });
    const json = await res.json();
    if (!res.ok) { setErr('Save failed: ' + json.error); setSaving(false); return; }
    setMsg(`Saved ${json.count} questions successfully.`);
    setQuestions([]);
    load();
    setSaving(false);
  }

  async function deleteBank(classId: string, subjectId: string) {
    if (!confirm('Delete ALL questions for this class/subject? This is permanent!')) return;
    const res = await fetch('/api/admin-questions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ class_id: classId, subject_id: subjectId }),
    });
    const json = await res.json();
    if (!res.ok) setErr(json.error);
    else { setMsg('Questions deleted.'); load(); }
  }

  const canAct = !!(filterClass && filterSubject);

  if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) {
    return (
      <div className="card text-center py-10">
        <p className="text-gray-400 text-sm">You have no assigned classes or subjects yet. Contact the admin.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <SectionTitle>Questions Editor</SectionTitle>
        <Alert type="success" msg={msg} />
        <Alert type="error" msg={err} />

        <div className="flex flex-wrap gap-3 mb-4">
          <select className="input w-auto" value={filterClass} onChange={e => setFilterClass(e.target.value)}>
            <option value="">Select Class</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input w-auto" value={filterSubject} onChange={e => setFilterSubject(e.target.value)}>
            <option value="">Select Subject</option>
            {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        {!canAct && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-700 mb-4">
            Select a class and subject above to upload or add questions.
          </div>
        )}

        <div className="flex flex-wrap gap-3 mb-4">
          <label className={`btn-secondary cursor-pointer ${!canAct ? 'opacity-50 pointer-events-none' : ''}`}>
            {uploading ? 'Reading Excel...' : '📊 Upload Excel'}
            <input ref={excelRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleExcelUpload} disabled={!canAct} />
          </label>
          <button onClick={addBlankQuestion} className={`btn-secondary ${!canAct ? 'opacity-50 cursor-not-allowed' : ''}`} disabled={!canAct}>
            ✏️ Add Question Manually
          </button>
          {questions.length > 0 && (
            <button onClick={() => setQuestions([])} className="btn-secondary text-red-600 border-red-200 bg-red-50">
              🗑 Clear All
            </button>
          )}
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-xs text-blue-700">
          <p className="font-semibold mb-1">Excel columns (row 1 must be header):</p>
          <p className="font-mono">question_text | option_a | option_b | option_c | option_d | correct_option</p>
          <p className="mt-1">correct_option must be A, B, C or D only.</p>
        </div>

        {questions.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-quest-navy">{questions.length} question(s) — Review, edit, then Save</p>
              <button onClick={saveAll} disabled={saving || !canAct} className="btn-primary px-5">
                {saving ? 'Saving...' : `💾 Save All ${questions.length} Questions`}
              </button>
            </div>
            <p className="text-xs text-amber-600">⚠️ Saving will replace ALL existing questions for this class/subject.</p>
            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              {questions.map((q, i) => (
                <QuestionEditor
                  key={i}
                  q={q}
                  index={i}
                  onChange={updated => updateQuestion(i, updated)}
                  onDelete={() => deleteQuestion(i)}
                  onImagePick={file => handleImagePick(i, file)}
                />
              ))}
            </div>
            <button onClick={saveAll} disabled={saving || !canAct} className="btn-primary w-full mt-2">
              {saving ? 'Saving...' : `💾 Save All ${questions.length} Questions`}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <SectionTitle>Question Banks</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-quest-light text-quest-navy text-left">
                <th className="px-3 py-2 font-semibold">Class</th>
                <th className="px-3 py-2 font-semibold">Subject</th>
                <th className="px-3 py-2 font-semibold text-right">Questions</th>
                <th className="px-3 py-2 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {counts.map(c => (
                <tr key={`${c.class_id}_${c.subject_id}`} className="border-b border-blue-50 hover:bg-blue-50/30">
                  <td className="px-3 py-2">{c.class_name}</td>
                  <td className="px-3 py-2">{c.subject_name}</td>
                  <td className="px-3 py-2 text-right font-semibold">{c.count}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <button onClick={() => openPreview(c.class_id, c.subject_id, c.class_name, c.subject_name)} className="text-quest-blue hover:text-blue-700 text-xs font-medium">👁 Preview</button>
                      <button onClick={() => deleteBank(c.class_id, c.subject_id)} className="text-red-500 hover:text-red-700 text-xs font-bold">Delete Bank</button>
                    </div>
                  </td>
                </tr>
              ))}
              {counts.length === 0 && <tr><td colSpan={4} className="text-center py-6 text-gray-400 text-sm">No questions uploaded yet for your classes/subjects.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Modal */}
      {previewBank && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center px-4 py-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-blue-100">
              <div>
                <p className="font-bold text-quest-navy text-sm">{previewBank.className} — {previewBank.subjectName}</p>
                <p className="text-xs text-gray-400 mt-0.5">Question Preview</p>
              </div>
              <button onClick={() => setPreviewBank(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold leading-none">✕</button>
            </div>

            {previewLoading ? (
              <div className="flex-1 flex items-center justify-center text-gray-400 py-12">Loading questions...</div>
            ) : previewQuestions.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-gray-400 py-12">No questions found.</div>
            ) : (
              <div className="flex-1 overflow-y-auto px-5 py-4">
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {previewQuestions.map((_: any, idx: number) => (
                    <button key={idx} onClick={() => setPreviewCurrent(idx)}
                      className={`w-8 h-8 rounded-lg text-xs font-semibold transition-all ${idx === previewCurrent ? 'bg-quest-navy text-white' : 'bg-blue-50 text-gray-500 hover:bg-blue-100'}`}>
                      {idx + 1}
                    </button>
                  ))}
                </div>
                {(() => {
                  const pq = previewQuestions[previewCurrent];
                  return (
                    <div>
                      <p className="text-sm font-semibold text-quest-navy mb-3 leading-relaxed">
                        {previewCurrent + 1}. {pq.question_text}
                      </p>
                      {pq.image_url && <img src={pq.image_url} alt="diagram" className="mb-3 max-h-48 rounded-lg border border-blue-100 object-contain" />}
                      <div className="space-y-2">
                        {(['A','B','C','D'] as const).map(key => {
                          const text = pq[`option_${key.toLowerCase()}`];
                          if (!text) return null;
                          const isCorrect = pq.correct_option === key;
                          return (
                            <div key={key} className={`flex items-start gap-3 px-4 py-3 rounded-xl border-2 text-sm ${isCorrect ? 'border-green-400 bg-green-50' : 'border-blue-100 bg-white'}`}>
                              <span className={`flex-shrink-0 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${isCorrect ? 'bg-green-500 text-white' : 'bg-quest-light text-quest-navy'}`}>{key}</span>
                              <span className={isCorrect ? 'text-green-800 font-medium' : 'text-gray-700'}>{text}</span>
                              {isCorrect && <span className="ml-auto text-green-500 text-xs font-bold flex-shrink-0">✓ Answer</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {!previewLoading && previewQuestions.length > 0 && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-blue-50">
                <button onClick={() => setPreviewCurrent(p => Math.max(0, p - 1))} disabled={previewCurrent === 0} className="btn-secondary text-xs px-4 py-2 disabled:opacity-40">← Prev</button>
                <span className="text-xs text-gray-400">{previewCurrent + 1} / {previewQuestions.length}</span>
                <button onClick={() => setPreviewCurrent(p => Math.min(previewQuestions.length - 1, p + 1))} disabled={previewCurrent === previewQuestions.length - 1} className="btn-primary text-xs px-4 py-2 disabled:opacity-40">Next →</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Teacher Tests Tab ──────────────────────────────────────────────────────
function TeacherTestsTab({ teacher }: { teacher: Teacher }) {
  const [tests, setTests] = useState<Test[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [editingTest, setEditingTest] = useState<Test | null>(null);

  const emptyForm = {
    title: '', class_id: '', subject_id: '', test_type: 'CA 1',
    duration_minutes: 30, total_questions: 20, total_marks: 20,
    start_time: '', end_time: '', test_code: '', randomize_options: false,
  };
  const [form, setForm] = useState(emptyForm);

  async function load() {
    const { data: cd } = await supabase.from('classes').select('*').in('id', teacher.class_ids).order('name');
    const { data: sd } = await supabase.from('subjects').select('*').in('id', teacher.subject_ids).order('name');
    // Load only tests belonging to teacher's classes AND subjects
    const { data: td } = await supabase
      .from('tests').select('*')
      .in('class_id', teacher.class_ids)
      .in('subject_id', teacher.subject_ids)
      .order('created_at', { ascending: false });
    if (cd) setClasses(cd as ClassRecord[]);
    if (sd) setSubjects(sd as Subject[]);
    if (td) setTests(td as Test[]);
  }

  useEffect(() => {
    if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) return;
    load();
  }, [teacher]);

  function getClassName(id: string) { return classes.find(cl => cl.id === id)?.name ?? id; }
  function getSubjectName(id: string) { return subjects.find(su => su.id === id)?.name ?? id; }

  function startEdit(t: Test) {
    setEditingTest(t);
    setForm({
      title: t.title, class_id: t.class_id, subject_id: t.subject_id, test_type: t.test_type,
      duration_minutes: t.duration_minutes, total_questions: t.total_questions,
      total_marks: (t as any).total_marks ?? t.total_questions,
      start_time: t.start_time ? t.start_time.slice(0, 16) : '',
      end_time: t.end_time ? t.end_time.slice(0, 16) : '',
      test_code: (t as any).test_code ?? '',
      randomize_options: (t as any).randomize_options ?? false,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() { setEditingTest(null); setForm(emptyForm); setErr(''); setMsg(''); }

  async function saveTest(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    const payload: any = {
      ...form,
      test_code: form.test_code.toUpperCase().trim(),
      start_time: form.start_time ? new Date(form.start_time).toISOString() : new Date().toISOString(),
      end_time: form.end_time ? new Date(form.end_time).toISOString() : new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    };
    if (editingTest) payload.id = editingTest.id;

    const res = await fetch('/api/admin-tests', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) { setErr('Failed: ' + json.error); return; }
    setMsg(editingTest ? 'Test updated.' : 'Test created.');
    setEditingTest(null); setForm(emptyForm); load();
  }

  async function toggleActive(test: Test) {
    const res = await fetch('/api/admin-tests', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: test.id, is_active: !test.is_active, end_time: test.end_time }),
    });
    if (!res.ok) setErr('Toggle failed');
    else load();
  }

  async function deleteTest(id: string, title: string) {
    if (!confirm(`Delete test "${title}"? ALL results for this test will also be deleted!`)) return;
    const res = await fetch('/api/admin-tests', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const json = await res.json();
    if (!res.ok) setErr('Delete failed: ' + json.error);
    else { setMsg('Test deleted.'); load(); }
  }

  function formatDT(dt: string) {
    if (!dt) return '—';
    return new Date(dt).toLocaleString('en-NG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  const testTypeOptions = ['CA 1', 'CA 2', 'CA 3', 'Exam', 'Mock Exam', 'Quiz'];

  if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) {
    return (
      <div className="card text-center py-10">
        <p className="text-gray-400 text-sm">You have no assigned classes or subjects yet. Contact the admin.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className={`card ${editingTest ? 'border-2 border-quest-accent' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <SectionTitle>{editingTest ? '✏️ Edit Test' : 'Create Test'}</SectionTitle>
          {editingTest && <button onClick={cancelEdit} className="text-xs text-gray-500 hover:text-red-600 font-medium">✕ Cancel</button>}
        </div>
        <Alert type="success" msg={msg} />
        <Alert type="error" msg={err} />
        <form onSubmit={saveTest} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Test Title</label>
            <input className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Mathematics CA 1 — JSS 2" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Class</label>
            <select className="input" value={form.class_id} onChange={e => setForm({ ...form, class_id: e.target.value })} required>
              <option value="">-- Select --</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
            <select className="input" value={form.subject_id} onChange={e => setForm({ ...form, subject_id: e.target.value })} required>
              <option value="">-- Select --</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Test Type</label>
            <input className="input" list="teacher-test-type-list" value={form.test_type} onChange={e => setForm({ ...form, test_type: e.target.value })} placeholder="e.g. CA 1, CA 2, Exam" />
            <datalist id="teacher-test-type-list">
              {testTypeOptions.map(t => <option key={t} value={t} />)}
            </datalist>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Test Code <span className="text-gray-400 font-normal">(optional)</span></label>
            <input className="input font-mono uppercase" placeholder="e.g. ENG001" value={form.test_code} onChange={e => setForm({ ...form, test_code: e.target.value.toUpperCase() })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Duration (mins)</label>
            <input type="number" className="input" value={form.duration_minutes} onChange={e => setForm({ ...form, duration_minutes: Number(e.target.value) })} required min={1} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">No. of Questions</label>
            <input type="number" className="input" value={form.total_questions} onChange={e => setForm({ ...form, total_questions: Number(e.target.value) })} required min={1} max={50} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Total Marks</label>
            <input type="number" className="input" value={form.total_marks} onChange={e => setForm({ ...form, total_marks: Number(e.target.value) })} required min={1} />
            <p className="text-xs text-gray-400 mt-0.5">Each correct = {form.total_questions > 0 ? (form.total_marks / form.total_questions).toFixed(1) : '—'} mark(s)</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Start</label>
            <input type="datetime-local" className="input" value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">End</label>
            <input type="datetime-local" className="input" value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={(form as any).randomize_options ?? false} onChange={e => setForm({ ...form, randomize_options: e.target.checked } as any)} className="w-4 h-4 accent-quest-blue" />
              <span className="text-sm font-medium text-gray-700">🔀 Randomize option order</span>
            </label>
          </div>
          <div className="sm:col-span-2 flex gap-3">
            <button type="submit" className="btn-primary">{editingTest ? 'Save Changes' : 'Create Test'}</button>
            {editingTest && <button type="button" onClick={cancelEdit} className="btn-secondary">Cancel</button>}
          </div>
        </form>
      </div>

      <div className="card">
        <SectionTitle>My Tests</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-quest-light text-quest-navy text-left">
                <th className="px-3 py-2 font-semibold">Title</th>
                <th className="px-3 py-2 font-semibold">Type</th>
                <th className="px-3 py-2 font-semibold">Class</th>
                <th className="px-3 py-2 font-semibold">Subject</th>
                <th className="px-3 py-2 font-semibold">Window</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {tests.map(t => (
                <tr key={t.id} className="border-b border-blue-50 hover:bg-blue-50/30">
                  <td className="px-3 py-2 font-medium max-w-[160px] truncate">{t.title}</td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${typeColor(t.test_type)}`}>{t.test_type}</span>
                  </td>
                  <td className="px-3 py-2">{getClassName(t.class_id)}</td>
                  <td className="px-3 py-2">{getSubjectName(t.subject_id)}</td>
                  <td className="px-3 py-2 text-xs text-gray-500">{t.start_time ? `${formatDT(t.start_time)} → ${formatDT(t.end_time)}` : '—'}</td>
                  <td className="px-3 py-2">
                    <button onClick={() => toggleActive(t)} className={`px-2 py-0.5 rounded-full text-xs font-semibold ${t.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {t.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <button onClick={() => startEdit(t)} className="text-quest-blue text-xs font-medium">Edit</button>
                      <button onClick={() => deleteTest(t.id, t.title)} className="text-red-500 text-xs font-bold">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {tests.length === 0 && <tr><td colSpan={7} className="text-center py-6 text-gray-400 text-sm">No tests yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Teacher Results Tab ────────────────────────────────────────────────────
function TeacherResultsTab({ teacher }: { teacher: Teacher }) {
  const [results, setResults] = useState<Result[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filterClass, setFilterClass] = useState('');
  const [filterSubject, setFilterSubject] = useState('');

  async function load() {
    const { data: cd } = await supabase.from('classes').select('*').in('id', teacher.class_ids).order('name');
    const { data: sd } = await supabase.from('subjects').select('*').in('id', teacher.subject_ids).order('name');
    const { data: rd } = await supabase
      .from('results').select('*')
      .in('class_id', teacher.class_ids)
      .in('subject_id', teacher.subject_ids)
      .order('created_at', { ascending: false });
    if (cd) setClasses(cd as ClassRecord[]);
    if (sd) setSubjects(sd as Subject[]);
    if (rd) setResults(rd as Result[]);
  }

  useEffect(() => {
    if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) return;
    load();
  }, [teacher]);

  function getClassName(id: string) { return classes.find(cl => cl.id === id)?.name ?? id; }
  function getSubjectName(id: string) { return subjects.find(su => su.id === id)?.name ?? id; }

  const filtered = results.filter(r => {
    if (filterClass && r.class_id !== filterClass) return false;
    if (filterSubject && r.subject_id !== filterSubject) return false;
    return true;
  });

  const testTypes: string[] = Array.from(new Set(filtered.map(r => r.test_type))).sort();

  interface BroadRow {
    reg_no: string;
    student_name: string;
    class_id: string;
    subject_id: string;
    [key: string]: Result | string | undefined;
  }

  const broadMap: Record<string, BroadRow> = {};
  filtered.forEach(r => {
    const key = `${r.reg_no}__${r.subject_id}`;
    if (!broadMap[key]) broadMap[key] = { reg_no: r.reg_no, student_name: r.student_name, class_id: r.class_id, subject_id: r.subject_id };
    broadMap[key][r.test_type] = r;
  });
  const broadsheet = Object.values(broadMap).sort((a, b) => a.student_name.localeCompare(b.student_name));

  function scoreCell(r: Result | undefined) {
    if (!r) return <span className="text-gray-300">—</span>;
    const cls = r.percentage >= 50 ? 'text-green-700' : 'text-red-600';
    return <span className={`font-medium ${cls}`}>{r.score}/{r.total} <span className="text-xs">({r.percentage}%)</span></span>;
  }

  function exportBroadsheet() {
    const rows = broadsheet.map((row, i) => {
      const out: any = { '#': i + 1, 'Name': row.student_name, 'Reg No': row.reg_no, 'Class': getClassName(row.class_id), 'Subject': getSubjectName(row.subject_id) };
      testTypes.forEach(tt => {
        const r = row[tt] as Result | undefined;
        out[`${tt} Score`] = r ? `${r.score}/${r.total}` : '';
        out[`${tt} %`] = r ? `${r.percentage}%` : '';
      });
      return out;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Broadsheet');
    XLSX.writeFile(wb, 'teacher_broadsheet.xlsx');
  }

  if (teacher.class_ids.length === 0 || teacher.subject_ids.length === 0) {
    return (
      <div className="card text-center py-10">
        <p className="text-gray-400 text-sm">You have no assigned classes or subjects yet. Contact the admin.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <SectionTitle>Results</SectionTitle>
        <div className="flex flex-wrap gap-3 mb-4">
          <select className="input w-auto" value={filterClass} onChange={e => setFilterClass(e.target.value)}>
            <option value="">All Classes</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input w-auto" value={filterSubject} onChange={e => setFilterSubject(e.target.value)}>
            <option value="">All Subjects</option>
            {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span className="flex items-center text-sm text-gray-500">{broadsheet.length} student(s)</span>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-quest-navy">Broadsheet</h3>
          <button onClick={exportBroadsheet} className="btn-secondary text-sm py-1.5 px-4">Export Excel</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-quest-navy text-white text-left">
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Reg No</th>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Subject</th>
                {testTypes.map(tt => (
                  <th key={tt} className="px-3 py-2 whitespace-nowrap">
                    <span className={`px-1.5 py-0.5 rounded text-xs ${typeColor(tt)}`}>{tt}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {broadsheet.map((row, i) => (
                <tr key={`${row.reg_no}_${row.subject_id}`} className="border-b border-blue-50 hover:bg-blue-50/30">
                  <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                  <td className="px-3 py-2 font-medium text-quest-navy">{row.student_name}</td>
                  <td className="px-3 py-2 font-mono text-xs">{row.reg_no}</td>
                  <td className="px-3 py-2">{getClassName(row.class_id)}</td>
                  <td className="px-3 py-2">{getSubjectName(row.subject_id)}</td>
                  {testTypes.map(tt => (
                    <td key={tt} className="px-3 py-2">{scoreCell(row[tt] as Result | undefined)}</td>
                  ))}
                </tr>
              ))}
              {broadsheet.length === 0 && <tr><td colSpan={5 + testTypes.length} className="text-center py-8 text-gray-400 text-sm">No results found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
