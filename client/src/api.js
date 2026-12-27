const KEY = 'fixflow.token'

export const getToken = () => localStorage.getItem(KEY)
export const setToken = (token) => {
  if (token) localStorage.setItem(KEY, token)
  else localStorage.removeItem(KEY)
}

export async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' })
}

export const ROLE_LABEL = {
  requester: 'Requester',
  technician: 'Technician',
  manager: 'Manager',
  admin: 'Administrator',
  superadmin: 'Super Admin'
}

/* The vendor role. There is only one such account. */
export const CONFIG_ROLES = ['requester', 'technician', 'manager', 'admin']
