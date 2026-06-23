import { GoogleLogin } from '@react-oauth/google'
import { useNavigate } from 'react-router-dom'
import API from '../api/axios'

export default function Login() {
  const navigate = useNavigate()

  const handleSuccess = async (response) => {
    const res = await API.post('/auth/google', {
      token: response.credential
    })
    localStorage.setItem('user', JSON.stringify(res.data.user))
    navigate('/dashboard')
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      height: '100vh', background: '#1a1a2e', color: 'white'
    }}>
      <h1 style={{ fontSize: '2.5rem', marginBottom: '10px' }}>📋 Task Tracker</h1>
      <p style={{ marginBottom: '30px', color: '#aaa' }}>Sign in to manage your tasks</p>
      <GoogleLogin onSuccess={handleSuccess} onError={() => alert('Login failed')} />
    </div>
  )
}