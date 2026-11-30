import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ChatBox from '../components/ChatBox'
import useAuth from '../hooks/useAuth'
import { supabase } from '../supabaseClient'
import { getSkills, initials, STATUS_LABEL } from '../skillsApi'

function useJobChats(skillId) {
  const [chats, setChats] = useState(null)
  useEffect(() => {
    supabase.rpc('job_chats', { p_skill: skillId }).then(({ data, error }) => {
      if (error) console.error(error)
      setChats(data || [])
    })
  }, [skillId])
  return chats
}

export default function JobsPage() {
  const [jobs, setJobs] = useState(null)

  useEffect(() => {
    getSkills().then((list) => setJobs(list.filter((s) => s.mine))).catch(() => setJobs([]))
  }, [])

  if (!jobs) return <div className="center-note">Loading...</div>

  return (
    <div className="skill-page">
      <Link to="/skills" className="back-link">← Back to Skill Swap</Link>
      <h2 style={{ margin: '12px 0' }}>Active jobs</h2>
      {jobs.length === 0 && <div className="empty-note">You have not offered any skill yet.</div>}
      {jobs.map((s) => (
        <div className="skill-card" key={s.id}>
          <div className="skill-card-top">
            <div>
              <b>{s.offers}</b>
              <div className="skill-meta">{s.category} · Wants: {s.wants}</div>
            </div>
            <span className={`status-pill ${s.status}`}>
              <i className="status-dot" />
              {STATUS_LABEL[s.status] || s.status}
            </span>
          </div>
          <div className="skill-card-bottom">
            <Link className="req" to={`/skills/${s.id}`}>Manage post</Link>
            <Link className="view-btn" to={`/jobs/${s.id}`}>View</Link>
          </div>
        </div>
      ))}
    </div>
  )
}

export function JobPeople() {
  const { skillId } = useParams()
  const chats = useJobChats(skillId)

  if (!chats) return <div className="center-note">Loading...</div>

  return (
    <div className="skill-page">
      <Link to="/jobs" className="back-link">← Back to Active jobs</Link>
      <h2 style={{ margin: '12px 0' }}>{chats.length} {chats.length === 1 ? 'chat' : 'chats'}</h2>
      {chats.length === 0 && <div className="empty-note">No one has chatted you about this job yet.</div>}
      {chats.map((c) => (
        <Link className="friend-row job-person" key={c.user_id} to={`/jobs/${skillId}/chat/${c.user_id}`}>
          <div className="avatar">{initials(c.full_name)}</div>
          <div className="friend-info">
            <b>{c.full_name}</b>
            <div className="skill-meta">@{c.username}</div>
          </div>
        </Link>
      ))}
    </div>
  )
}

export function JobChat() {
  const { skillId, userId } = useParams()
  const { profile } = useAuth()
  const chats = useJobChats(skillId)

  if (!chats) return <div className="center-note">Loading...</div>

  const chat = chats.find((c) => c.user_id === userId)
  const iAmChatter = profile.id === userId
  const back = iAmChatter ? `/skills/${skillId}` : `/jobs/${skillId}`

  if (!chat) {
    return (
      <div className="skill-page">
        <Link to="/skills" className="back-link">← Back</Link>
        <p>This job chat isn't available.</p>
      </div>
    )
  }

  return (
    <div className="dm-page">
      <div className="dm-header">
        <Link to={back} className="back-link">← Back</Link>
        <div>
          <b>{iAmChatter ? chat.poster_name : chat.full_name}</b>
          <div className="skill-meta">Job: {chat.offers}</div>
        </div>
      </div>
      <p className="dm-note">Messages can be reviewed by admins for safety.</p>
      <ChatBox key={`${skillId}-${userId}`} room={`job:${skillId}:${userId}`} />
    </div>
  )
}