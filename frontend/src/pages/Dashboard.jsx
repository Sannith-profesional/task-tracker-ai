import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import API from '../api/axios'

const GROQ_API_KEY = import.meta.env.VITE_GROQ_API_KEY

const PRIORITY_COLORS = {
  high: '#e94560',
  medium: '#f59e0b',
  low: '#059669'
}

async function callGroq(prompt) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 1024,
      temperature: 0.7
    })
  })
  const data = await response.json()
  return data.choices?.[0]?.message?.content || ''
}

async function getAISuggestion(title) {
  const text = await callGroq(`You are a smart task assistant. Given a task title, suggest helpful details.
Task title: "${title}"
Respond ONLY with a JSON object (no markdown, no backticks):
{
  "description": "a clear 1-2 sentence description",
  "priority": "high or medium or low",
  "tags": "comma separated relevant tags max 3",
  "subtasks": ["subtask 1", "subtask 2", "subtask 3"]
}`)
  try { return JSON.parse(text.replace(/```json|```/g, '').trim()) }
  catch { return null }
}

async function generateTasksFromGoal(goal) {
  const text = await callGroq(`Generate 5 actionable tasks for this goal: "${goal}".
Return ONLY a JSON array, no markdown, no backticks:
[
  {"title": "Task title", "description": "Brief description", "tags": "tag1, tag2"}
]`)
  try { return JSON.parse(text.replace(/```json|```/g, '').trim()) }
  catch { return null }
}

export default function Dashboard() {
  const [tasks, setTasks] = useState([])
  const [search, setSearch] = useState('')
  const [filterPriority, setFilterPriority] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [showAiForm, setShowAiForm] = useState(false)
  const [timer, setTimer] = useState(25 * 60)
  const [timerRunning, setTimerRunning] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiSuggestion, setAiSuggestion] = useState(null)
  const [aiError, setAiError] = useState('')
  const [aiGoal, setAiGoal] = useState('')
  const [aiGoalPriority, setAiGoalPriority] = useState('medium')
  const [aiGoalLoading, setAiGoalLoading] = useState(false)
  const timerRef = useRef(null)
  const aiDebounceRef = useRef(null)
  const navigate = useNavigate()
  const user = JSON.parse(localStorage.getItem('user') || '{}')

  const [form, setForm] = useState({
    title: '', description: '', priority: 'medium',
    tags: '', due_date: '', status: 'pending'
  })

  useEffect(() => {
    if (!user.email) { navigate('/'); return }
    fetchTasks()
  }, [search, filterPriority])

  useEffect(() => {
    if (timerRunning) {
      timerRef.current = setInterval(() => {
        setTimer(t => {
          if (t <= 1) {
            clearInterval(timerRef.current)
            setTimerRunning(false)
            alert('🍅 Pomodoro done! Take a break.')
            return 25 * 60
          }
          return t - 1
        })
      }, 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [timerRunning])

  useEffect(() => {
    if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current)
    if (form.title.trim().length < 4) {
      setAiSuggestion(null); setAiError(''); return
    }
    aiDebounceRef.current = setTimeout(async () => {
      setAiLoading(true); setAiError(''); setAiSuggestion(null)
      const result = await getAISuggestion(form.title)
      setAiLoading(false)
      if (result) setAiSuggestion(result)
      else setAiError('Could not get AI suggestion. Try again.')
    }, 800)
    return () => clearTimeout(aiDebounceRef.current)
  }, [form.title])

  const applyAISuggestion = () => {
    if (!aiSuggestion) return
    setForm(f => ({
      ...f,
      description: aiSuggestion.description || f.description,
      priority: aiSuggestion.priority || f.priority,
      tags: aiSuggestion.tags || f.tags
    }))
    setAiSuggestion(null)
  }

  const fetchTasks = async () => {
    const res = await API.get(`/tasks/?user_id=${user.id}&search=${search}&priority=${filterPriority}`)
    setTasks(res.data)
  }

  const addTask = async () => {
    if (!form.title) return
    await API.post('/tasks/', { ...form, user_id: user.id })
    setForm({ title: '', description: '', priority: 'medium', tags: '', due_date: '', status: 'pending' })
    setShowForm(false); setAiSuggestion(null)
    fetchTasks()
  }

  const generateAITasks = async () => {
    if (!aiGoal) return
    setAiGoalLoading(true)
    const result = await generateTasksFromGoal(aiGoal)
    if (result) {
      for (const task of result) {
        await API.post('/tasks/', {
          title: task.title,
          description: task.description,
          tags: task.tags,
          priority: aiGoalPriority,
          status: 'pending',
          user_id: user.id
        })
      }
      setAiGoal(''); setShowAiForm(false)
      fetchTasks()
      alert(`✅ ${result.length} AI tasks created!`)
    } else {
      alert('Error generating tasks. Try again!')
    }
    setAiGoalLoading(false)
  }

  const updateStatus = async (id, status) => {
    await API.put(`/tasks/${id}`, { status }); fetchTasks()
  }

  const deleteTask = async (id) => {
    await API.delete(`/tasks/${id}`); fetchTasks()
  }

  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const pending = tasks.filter(t => t.status === 'pending')
  const inProgress = tasks.filter(t => t.status === 'in_progress')
  const completed = tasks.filter(t => t.status === 'completed')
  const progress = tasks.length ? Math.round((completed.length / tasks.length) * 100) : 0

  const s = {
    page: { background: '#1a1a2e', minHeight: '100vh', color: 'white', padding: '20px', fontFamily: 'sans-serif' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
    card: { background: '#16213e', borderRadius: '12px', padding: '20px', flex: 1 },
    task: { background: '#0f3460', borderRadius: '8px', padding: '12px', marginBottom: '10px' },
    btn: (bg) => ({ background: bg, border: 'none', color: 'white', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', marginRight: '5px', fontSize: '12px' }),
    input: { width: '100%', padding: '10px', borderRadius: '8px', border: 'none', background: '#0f3460', color: 'white', marginBottom: '10px', boxSizing: 'border-box' },
    badge: (p) => ({ background: PRIORITY_COLORS[p], borderRadius: '4px', padding: '2px 8px', fontSize: '11px', marginRight: '5px' }),
    aiBox: { background: 'linear-gradient(135deg, #1e1040, #0f2040)', border: '1px solid #7c3aed', borderRadius: '10px', padding: '14px', marginBottom: '10px' },
    aiTag: { display: 'inline-block', background: '#7c3aed', color: 'white', fontSize: '10px', fontWeight: 'bold', padding: '2px 8px', borderRadius: '4px', marginBottom: '8px' },
    subtaskItem: { background: '#0f3460', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', color: '#ccc', marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '6px' }
  }

  return (
    <div style={s.page}>
      <div style={s.header}>
        <h2>📋 Task Tracker</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span>👤 {user.name}</span>
          <button style={s.btn('#e94560')} onClick={() => { localStorage.clear(); navigate('/') }}>Logout</button>
        </div>
      </div>

      <div style={{ ...s.card, marginBottom: '20px' }}>
        <h3>Good day, {user.name}! You have {pending.length} tasks pending.</h3>
        <div style={{ background: '#0f3460', borderRadius: '8px', height: '12px', marginTop: '10px' }}>
          <div style={{ background: '#7c3aed', width: `${progress}%`, height: '100%', borderRadius: '8px', transition: 'width 0.3s' }} />
        </div>
        <p style={{ color: '#aaa', fontSize: '12px', marginTop: '5px' }}>{progress}% completed ({completed.length}/{tasks.length} tasks)</p>
      </div>

      <div style={{ ...s.card, marginBottom: '20px', textAlign: 'center' }}>
        <h3>🍅 Pomodoro Timer</h3>
        <div style={{ fontSize: '3rem', fontWeight: 'bold', margin: '10px 0' }}>{formatTime(timer)}</div>
        <button style={s.btn(timerRunning ? '#e94560' : '#059669')} onClick={() => setTimerRunning(!timerRunning)}>
          {timerRunning ? '⏸ Pause' : '▶ Start'}
        </button>
        <button style={s.btn('#6b7280')} onClick={() => { setTimerRunning(false); setTimer(25 * 60) }}>↺ Reset</button>
      </div>

      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <input style={{ ...s.input, marginBottom: 0, flex: 2 }} placeholder="🔍 Search tasks..."
          value={search} onChange={e => setSearch(e.target.value)} />
        <select style={{ ...s.input, marginBottom: 0, flex: 1 }}
          value={filterPriority} onChange={e => setFilterPriority(e.target.value)}>
          <option value="">All Priorities</option>
          <option value="high">🔴 High</option>
          <option value="medium">🟡 Medium</option>
          <option value="low">🟢 Low</option>
        </select>
        <button style={s.btn('#7c3aed')} onClick={() => { setShowForm(!showForm); setShowAiForm(false) }}>+ New Task</button>
        <button style={s.btn('#059669')} onClick={() => { setShowAiForm(!showAiForm); setShowForm(false) }}>🤖 AI Tasks</button>
      </div>

      {showAiForm && (
        <div style={{ ...s.card, marginBottom: '20px', border: '1px solid #059669' }}>
          <div style={s.aiTag}>🤖 AI TASK GENERATOR</div>
          <h3 style={{ marginBottom: '10px' }}>Generate Tasks from a Goal</h3>
          <p style={{ color: '#aaa', fontSize: '13px', marginBottom: '10px' }}>Describe your goal and AI will create 5 tasks automatically!</p>
          <input style={s.input} placeholder="e.g. Prepare for exam, Build a website, Learn Python..."
            value={aiGoal} onChange={e => setAiGoal(e.target.value)} />
          <select style={s.input} value={aiGoalPriority} onChange={e => setAiGoalPriority(e.target.value)}>
            <option value="high">🔴 High Priority</option>
            <option value="medium">🟡 Medium Priority</option>
            <option value="low">🟢 Low Priority</option>
          </select>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button style={s.btn('#059669')} onClick={generateAITasks} disabled={aiGoalLoading}>
              {aiGoalLoading ? '⏳ Generating...' : '✨ Generate 5 Tasks'}
            </button>
            <button style={s.btn('#6b7280')} onClick={() => setShowAiForm(false)}>Cancel</button>
          </div>
        </div>
      )}

      {showForm && (
        <div style={{ ...s.card, marginBottom: '20px' }}>
          <h3>Add New Task</h3>
          <div style={{ position: 'relative' }}>
            <input style={s.input} placeholder="Title * (AI will suggest details as you type...)"
              value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
            {aiLoading && <span style={{ position: 'absolute', right: '12px', top: '10px', fontSize: '12px', color: '#7c3aed' }}>✨ thinking...</span>}
          </div>

          {aiSuggestion && (
            <div style={s.aiBox}>
              <div style={s.aiTag}>✨ AI SUGGESTION</div>
              <p style={{ fontSize: '13px', color: '#d1c4e9', margin: '0 0 8px' }}>{aiSuggestion.description}</p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px', alignItems: 'center' }}>
                <span style={s.badge(aiSuggestion.priority)}>{aiSuggestion.priority}</span>
                <span style={{ fontSize: '11px', color: '#a78bfa' }}>🏷️ {aiSuggestion.tags}</span>
              </div>
              {aiSuggestion.subtasks?.map((st, i) => (
                <div key={i} style={s.subtaskItem}><span style={{ color: '#7c3aed' }}>→</span> {st}</div>
              ))}
              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button style={s.btn('#7c3aed')} onClick={applyAISuggestion}>✅ Apply</button>
                <button style={s.btn('#374151')} onClick={() => setAiSuggestion(null)}>✕ Dismiss</button>
              </div>
            </div>
          )}

          {aiError && <p style={{ color: '#e94560', fontSize: '12px', marginBottom: '8px' }}>{aiError}</p>}

          <textarea style={{ ...s.input, height: '80px', resize: 'vertical' }} placeholder="Description"
            value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          <div style={{ display: 'flex', gap: '10px' }}>
            <select style={{ ...s.input, flex: 1 }} value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}>
              <option value="high">🔴 High Priority</option>
              <option value="medium">🟡 Medium Priority</option>
              <option value="low">🟢 Low Priority</option>
            </select>
            <input style={{ ...s.input, flex: 1 }} type="datetime-local" value={form.due_date}
              onChange={e => setForm({ ...form, due_date: e.target.value })} />
          </div>
          <input style={s.input} placeholder="Tags (comma separated: work, urgent)"
            value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} />
          <div style={{ display: 'flex', gap: '10px' }}>
            <button style={s.btn('#7c3aed')} onClick={addTask}>✅ Add Task</button>
            <button style={s.btn('#6b7280')} onClick={() => { setShowForm(false); setAiSuggestion(null) }}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '20px' }}>
        {[
          { label: '⏳ Pending', items: pending, color: '#f59e0b' },
          { label: '🔄 In Progress', items: inProgress, color: '#0891b2' },
          { label: '✅ Completed', items: completed, color: '#059669' }
        ].map(({ label, items, color }) => (
          <div key={label} style={s.card}>
            <h3 style={{ color }}>{label} ({items.length})</h3>
            {items.map(t => (
              <div key={t.id} style={s.task}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ textDecoration: t.status === 'completed' ? 'line-through' : 'none', color: t.status === 'completed' ? '#aaa' : 'white' }}>
                    {t.title}
                  </strong>
                  <span style={s.badge(t.priority)}>{t.priority}</span>
                </div>
                {t.description && <p style={{ color: '#aaa', fontSize: '12px', margin: '5px 0' }}>{t.description}</p>}
                {t.due_date && <p style={{ color: '#f59e0b', fontSize: '11px' }}>📅 {new Date(t.due_date).toLocaleDateString()}</p>}
                {t.tags && <p style={{ color: '#7c3aed', fontSize: '11px' }}>🏷️ {t.tags}</p>}
                <div style={{ marginTop: '8px' }}>
                  {t.status === 'pending' && <button style={s.btn('#0891b2')} onClick={() => updateStatus(t.id, 'in_progress')}>Start</button>}
                  {t.status === 'in_progress' && <button style={s.btn('#059669')} onClick={() => updateStatus(t.id, 'completed')}>Complete</button>}
                  <button style={s.btn('#e94560')} onClick={() => deleteTask(t.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}