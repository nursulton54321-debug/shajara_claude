import api from './axios'
import axios from 'axios'

export const updateMe       = (data) => api.patch('/auth/me/update/', data)
export const hisobSavoli    = ()     => api.get('/auth/hisob-savoli/')
export const royxatdanOt    = (data) => api.post('/auth/register/', data)
export const telegramHavola = ()     => api.get('/auth/telegram/')
export const telegramUzish  = ()     => api.delete('/auth/telegram/')
export const changePassword = (data) => api.post('/auth/me/change-password/', data)

// ── Rol boshqaruvi (faqat admin) ──
export const getRoles       = ()            => api.get('/auth/roles/')
export const listUsers      = ()            => api.get('/auth/users/')
export const updateUserRole = (id, role)    => api.patch(`/auth/users/${id}/`, { role })
export const yangiAzolar    = ()            => api.get('/auth/users/yangi/')
export const azolarKorildi  = ()            => api.post('/auth/users/yangi/')
export const shaxsSorovi    = (id, tasdiq)  => api.post(`/auth/users/${id}/shaxs/`, { tasdiq })
/** Bosh admin uchun: boshqa odamning kabineti (MyProfilePage bilan bir xil amallar) */
export const kabinetAmallari = (id) => ({
  yukla:     ()     => api.get(`/auth/users/${id}/kabinet/`),
  saqla:     (data) => api.patch(`/auth/users/${id}/kabinet/`, data),
  shaxs:     (pid)  => api.post(`/auth/users/${id}/kabinet/shaxs/`, { person_id: pid }),
  tgHavola:  ()     => api.get(`/auth/users/${id}/kabinet/telegram/`),
  tgUzish:   ()     => api.delete(`/auth/users/${id}/kabinet/telegram/`),
  kirish:    (data) => api.patch(`/auth/users/${id}/`, data),
})
export const deleteUser     = (id)          => api.delete(`/auth/users/${id}/`)
export const updateUser     = (id, data)    => api.patch(`/auth/users/${id}/`, data)
