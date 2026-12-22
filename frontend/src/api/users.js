import api from './axios'
import axios from 'axios'

export const updateMe       = (data) => api.patch('/auth/me/update/', data)
export const changePassword = (data) => api.post('/auth/me/change-password/', data)

// ── Rol boshqaruvi (faqat admin) ──
export const getRoles       = ()            => api.get('/auth/roles/')
export const listUsers      = ()            => api.get('/auth/users/')
export const updateUserRole = (id, role)    => api.patch(`/auth/users/${id}/`, { role })
export const deleteUser     = (id)          => api.delete(`/auth/users/${id}/`)
export const updateUser     = (id, data)    => api.patch(`/auth/users/${id}/`, data)
